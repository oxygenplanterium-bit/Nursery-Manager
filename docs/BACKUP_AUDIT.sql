-- Activity log + daily server backup (run once in Supabase > SQL Editor)

-- 1. Activity log: every add, change, confirm, decline, remove and delete is recorded automatically.
create table if not exists public.audit_log (
  id bigserial primary key,
  at timestamptz not null default now(),
  who uuid,
  op text not null,
  path text not null,
  changes jsonb
);
create index if not exists audit_log_at on public.audit_log (at desc);
alter table public.audit_log enable row level security;
drop policy if exists audit_select on public.audit_log;
create policy audit_select on public.audit_log for select to authenticated using (public.is_owner());
revoke all on public.audit_log from anon, authenticated;
grant select on public.audit_log to authenticated;

create or replace function public.jsonb_changes(a jsonb, b jsonb) returns jsonb
language plpgsql immutable as $$
declare r jsonb := '{}'::jsonb; k text; k2 text;
begin
  if jsonb_typeof(a) is distinct from 'object' or jsonb_typeof(b) is distinct from 'object' then
    return jsonb_build_object('.', jsonb_build_object('o', a, 'n', b));
  end if;
  for k in select jsonb_object_keys(a) union select jsonb_object_keys(b) loop
    if (a -> k) is not distinct from (b -> k) then continue; end if;
    if jsonb_typeof(a -> k) = 'object' and jsonb_typeof(b -> k) = 'object' then
      for k2 in select jsonb_object_keys(a -> k) union select jsonb_object_keys(b -> k) loop
        if (a -> k -> k2) is distinct from (b -> k -> k2) then
          r := r || jsonb_build_object(k || '.' || k2, jsonb_build_object('o', a -> k -> k2, 'n', b -> k -> k2));
        end if;
      end loop;
    else
      r := r || jsonb_build_object(k, jsonb_build_object('o', a -> k, 'n', b -> k));
    end if;
  end loop;
  return r;
end $$;

create or replace function public.docs_audit() returns trigger
language plpgsql security definer set search_path = public as $$
declare p text := coalesce(new.path, old.path); ch jsonb;
begin
  if p like 'photos/%' or p like 'chatph/%' or p like 'push/%' or p like '%/pdf' or p like 'lock%' then return coalesce(new, old); end if;
  if tg_op = 'INSERT' then ch := jsonb_build_object('new', new.data);
  elsif tg_op = 'DELETE' then ch := jsonb_build_object('old', old.data);
  else
    if new.data is not distinct from old.data then return new; end if;
    ch := public.jsonb_changes(old.data, new.data);
  end if;
  insert into public.audit_log(who, op, path, changes) values (auth.uid(), tg_op, p, ch);
  return coalesce(new, old);
end $$;

drop trigger if exists docs_audit on public.docs;
create trigger docs_audit after insert or update or delete on public.docs
  for each row execute function public.docs_audit();

-- 2. Daily copy of all data (photos left out) kept for 30 days
create table if not exists public.docs_backup (
  day date not null,
  path text not null,
  data jsonb,
  primary key (day, path)
);
alter table public.docs_backup enable row level security;
drop policy if exists backup_select on public.docs_backup;
create policy backup_select on public.docs_backup for select to authenticated using (public.is_owner());
revoke all on public.docs_backup from anon, authenticated;
grant select on public.docs_backup to authenticated;

create or replace function public.daily_backup() returns void
language plpgsql security definer set search_path = public as $$
declare d date := (now() at time zone 'Asia/Kolkata')::date;
begin
  delete from public.docs_backup where day = d;
  insert into public.docs_backup(day, path, data)
    select d, path, data from public.docs
    where path not like 'photos/%' and path not like 'chatph/%' and path not like 'push/%' and path not like 'lock%';
  delete from public.docs_backup where day < d - 30;
  delete from public.audit_log where at < now() - interval '400 days';
end $$;

create extension if not exists pg_cron;
select cron.unschedule(jobid) from cron.job where jobname = 'nursery-daily-backup';
select cron.schedule('nursery-daily-backup', '30 16 * * *', 'select public.daily_backup()');  -- 10:00 PM India time
select public.daily_backup();  -- first copy now
