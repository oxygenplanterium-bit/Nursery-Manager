# Phone notifications for chat (one-time setup)

Chat already shows notifications while the app is open or recently used. To get notifications when the app is fully closed, the Android web app (installed from Chrome) and the iPhone web app (added to Home Screen) use Web Push. This needs one small function in your Supabase project. The Android APK shows notifications only while the app is running in the background.

## 1. Create the function
1. Supabase dashboard > Edge Functions > Create a new function > "Via Editor". Name it `chat-push`.
2. Paste the whole content of `supabase/functions/chat-push/index.ts` and Deploy.
3. Open the function's Settings and switch OFF "Verify JWT" (the database trigger calls it without a login token).

## 2. Add the secrets
Edge Functions > Secrets > add:
- `VAPID_PUBLIC_KEY`  = the public key (also inside www/index.html as VAPID_PUB)
- `VAPID_PRIVATE_KEY` = the private key you were given (keep it secret)
- `VAPID_SUBJECT`     = `mailto:oxygenplanterium@gmail.com`
- `WEBHOOK_SECRET`    = a long random value (at least 32 characters). Use the SAME value in the SQL below. Without it the function refuses every call.

## 3. Connect it to chat messages
SQL Editor > New query > paste, you can leave `ANON_KEY` as it is or put your project's public key there, then Run:

```sql
create extension if not exists pg_net with schema extensions;
create or replace function public.chat_push_notify() returns trigger language plpgsql security definer as $$
begin
  perform net.http_post(
    url := 'https://jbcyzywfjvfihkuyrhqw.supabase.co/functions/v1/chat-push',
    headers := jsonb_build_object('Content-Type','application/json','Authorization','Bearer ANON_KEY','x-webhook-secret','YOUR_WEBHOOK_SECRET'),
    body := jsonb_build_object('record', jsonb_build_object('path', new.path, 'data', new.data),
                               'old_record', case when tg_op = 'UPDATE' then jsonb_build_object('path', old.path, 'data', old.data) else null end));
  return new;
end $$;
drop trigger if exists chat_push on public.docs;
create trigger chat_push after insert or update on public.docs
  for each row when (new.path like 'chat/%') execute function public.chat_push_notify();
```

## 4. Turn it on in each phone
Open the Chat tab > "Turn on notifications" and allow notifications.
