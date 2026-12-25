/* Keeps a copy of the server data on this phone and holds entries made without internet until they can be sent. */
let idb = null;
const open = () => idb || (idb = new Promise((res, rej) => { const r = indexedDB.open('nmOffline', 1); r.onupgradeneeded = () => r.result.createObjectStore('k'); r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error); }));
const get = k => open().then(d => new Promise(res => { const q = d.transaction('k').objectStore('k').get(k); q.onsuccess = () => res(q.result); q.onerror = () => res(undefined); })).catch(() => undefined);
const put = (k, v) => open().then(d => new Promise(res => { const t = d.transaction('k', 'readwrite'); t.objectStore('k').put(v, k); t.oncomplete = t.onerror = () => res(); })).catch(() => {});

const offline = () => navigator.onLine === false;
const copy = v => v == null ? v : JSON.parse(JSON.stringify(v));
const merge = (a, b) => { const r = Object.assign({}, a || {}); Object.keys(b || {}).forEach(k => { const v = b[k]; if (v === null) delete r[k]; else if (typeof v === 'object' && !Array.isArray(v)) r[k] = merge(r[k] && typeof r[k] === 'object' ? r[k] : {}, v); else r[k] = v; }); return r; };
const snap = d => ({ exists: d != null, data: () => d == null ? undefined : copy(d) });
/* sign-in, approval, payment and lock records always need the server */
const QUEUE = /^(days|meta|chat|chatph|photos|handover)\//, NEVER = /^meta\/(lock|security|subscription|subclaim)$/;
const canQueue = p => QUEUE.test(p) && !NEVER.test(p);

export function withOffline(db, uid) {
  let q = [], busy = false;
  const loaded = get('queue').then(v => { q = v || []; count(); });
  const listeners = {};   /* path -> Set of callbacks */
  const count = () => { try { localStorage.setItem('crPending', String(q.length)); } catch (e) {} window.dispatchEvent(new Event('atbar')); };
  const saveQ = () => put('queue', q).then(count);
  const overlay = (path, data) => q.filter(o => o.path === path).reduce((d, o) => merge(d, o.d), data == null ? data : copy(data));
  const local = async path => { await loaded; const c = await get('d:' + path); const d = overlay(path, c ? c.v : null); return (c || q.some(o => o.path === path)) ? { d } : null; };
  const store = (path, v) => put('d:' + path, { v });
  const tell = async path => { const l = listeners[path]; if (!l) return; const x = await local(path); if (x) l.forEach(f => f(snap(x.d))); };
  async function enqueue(path, d) { q.push({ path, d: copy(d), uid: uid(), at: Date.now() }); await saveQ(); await tell(path); }

  async function send(o) {
    const d = db.doc(o.path), s = await d.get();
    if (/^days\//.test(o.path)) {
      const day = o.path.slice(5), ix = await db.doc('meta/index').get(), days = (ix.exists && ix.data().d) || {};
      if ((s.exists && s.data().closed) || Object.keys(days).some(k => k > day)) return 'late';
    }
    if (s.exists) await d.update(o.d); else await d.set(o.d);
    return 'ok';
  }
  async function flush() {
    await loaded; if (busy || offline() || !q.length || !uid()) return; busy = true;
    const notSent = [];
    try {
      while (q.length) {
        const o = q[0];
        if (o.uid !== uid()) break;
        try { if (await send(o) === 'late') notSent.push(o); }
        catch (e) { if (e && e.code === 'unavailable') break; notSent.push(o); }
        q.shift(); await saveQ();
        const x = await db.doc(o.path).get().catch(() => null); if (x) { await store(o.path, x.exists ? x.data() : null); await tell(o.path); }
      }
    } finally { busy = false; }
    if (notSent.length) {
      await put('held', ((await get('held')) || []).concat(notSent));
      alert(notSent.length + ' entr' + (notSent.length === 1 ? 'y' : 'ies') + ' made without internet could not be added, because that day is already closed or the server refused it:\n' + notSent.map(o => o.path + ' at ' + new Date(o.at).toLocaleString('en-IN')).join('\n') + '\nPlease check and enter again.');
    }
  }
  window.addEventListener('online', () => setTimeout(flush, 800)); setInterval(flush, 30000); setTimeout(flush, 4000);

  async function write(path, d, run) {
    await loaded;
    if (!canQueue(path)) return run();
    if (offline() || q.some(o => o.path === path)) { await enqueue(path, d); flush(); return; }
    try { await Promise.race([run(), new Promise((_, no) => setTimeout(() => no(Object.assign(new Error('timeout'), { code: 'unavailable' })), 15000))]); }
    catch (e) { if (!e || e.code !== 'unavailable') throw e; await enqueue(path, d); }
  }

  return {
    async list(prefix, field) {
      const k = 'l:' + prefix + '|' + (field || '');
      const old = async () => { const c = await get(k); if (!c) return null; return field ? c : c.map(x => ({ path: x.path, data: overlay(x.path, x.data) })); };
      if (offline()) { const c = await old(); if (c) return c; }
      try { const l = await db.list(prefix, field); put(k, l); return field ? l : l.map(x => ({ path: x.path, data: overlay(x.path, x.data) })); }
      catch (e) { const c = await old(); if (c) return c; throw e; }
    },
    watch(prefix, cb) {
      let live = false, dead = false;
      const k = 'l:' + prefix + '|';
      const early = () => get(k).then(c => { if (c && !live && !dead) cb(c.map(x => ({ path: x.path, data: overlay(x.path, x.data) }))); });
      const t = setTimeout(early, offline() ? 0 : 2500);
      const stop = db.watch(prefix, l => { live = true; put(k, l); cb(l.map(x => ({ path: x.path, data: overlay(x.path, x.data) }))); });
      return () => { dead = true; clearTimeout(t); stop(); };
    },
    doc(path) {
      const d = db.doc(path);
      return {
        async get() {
          if (offline()) { const x = await local(path); if (x) return snap(x.d); }
          try { const s = await d.get(); await loaded; const v = s.exists ? s.data() : null; store(path, v); return snap(overlay(path, v)); }
          catch (e) { const x = await local(path); if (x) return snap(x.d); throw e; }
        },
        set: v => write(path, v, () => d.set(v).then(() => store(path, v))),
        update: v => write(path, v, () => d.update(v)),
        delete: () => d.delete().then(() => store(path, null)),
        acquire: o => d.acquire(o),
        onSnapshot(ok, err) {
          let live = false, dead = false;
          (listeners[path] = listeners[path] || new Set()).add(ok);
          const early = () => local(path).then(x => { if (x && !live && !dead) ok(snap(x.d)); });
          const t = setTimeout(early, offline() ? 0 : 2500);
          const stop = d.onSnapshot(s => { live = true; loaded.then(() => { const v = s.exists ? s.data() : null; store(path, v); ok(snap(overlay(path, v))); }); }, e => { if (offline() || (e && e.code === 'unavailable')) early(); else if (err) err(e); });
          return () => { dead = true; clearTimeout(t); listeners[path].delete(ok); stop(); };
        }
      };
    }
  };
}
export const clearCopies = () => open().then(d => { const s = d.transaction('k', 'readwrite').objectStore('k'); const r = s.getAllKeys(); r.onsuccess = () => r.result.forEach(k => { if (k !== 'queue' && k !== 'held') s.delete(k); }); }).catch(() => {});
export function storedSession() {
  try { for (let i = 0; i < localStorage.length; i++) { const k = localStorage.key(i); if (/^sb-.*-auth-token$/.test(k)) { const s = JSON.parse(localStorage.getItem(k)); if (s && s.user) return s; } } } catch (e) {}
  return null;
}
