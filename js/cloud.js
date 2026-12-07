// Stockage en ligne sur Supabase : connexion, copie locale par compte, file d'envoi hors ligne et mises à jour en direct.
//
// Principe : l'application continue de travailler sur l'objet `db` en mémoire (store.js).
// À chaque sauvegarde, on compare chaque enregistrement avec la dernière version connue du
// serveur et on met en file d'attente ce qui a changé. La file est conservée dans le navigateur
// et envoyée dès que le réseau est disponible. Les changements faits sur un autre appareil
// arrivent en direct (Realtime) ou au retour sur l'application.
import { SUPABASE_URL, SUPABASE_ANON_KEY } from './config.js';
import { db, DEFAULT_SETTINGS, openAccount, setDb, commitRemote, setSyncHook, COLLECTIONS } from './store.js';

const LIB = 'https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2.120.0/+esm';
const CFG_KEY = 'gc_supabase';
const LAST_USER = 'gc_last_user';
const PAGE = 1000;

/* ---------- Configuration du projet ---------- */
export function getConfig() {
  try {
    const o = JSON.parse(localStorage.getItem(CFG_KEY) || 'null');
    if (o?.url && o?.key) return { ...o, source: 'appareil' };
  } catch { /* configuration illisible : ignorée */ }
  if (SUPABASE_URL && SUPABASE_ANON_KEY) return { url: SUPABASE_URL, key: SUPABASE_ANON_KEY, source: 'code' };
  return null;
}
export function saveConfig(url, key) {
  localStorage.setItem(CFG_KEY, JSON.stringify({ url: url.trim().replace(/\/+$/, ''), key: key.trim() }));
}
export function clearConfig() { localStorage.removeItem(CFG_KEY); }

/* ---------- Client Supabase ---------- */
export let sb = null;
export async function initClient(cfg = getConfig()) {
  const { createClient } = await import(LIB);
  sb = createClient(cfg.url, cfg.key, {
    auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true, storageKey: 'gc-auth' },
  });
  return sb;
}

/** Utilise un client déjà créé (tests). */
export function useClient(client) { sb = client; }

/** Vérifie qu'une URL et une clé pointent vers un projet joignable (avant de les enregistrer). */
export async function testConfig(url, key) {
  const res = await fetch(`${url.trim().replace(/\/+$/, '')}/auth/v1/settings`, { headers: { apikey: key.trim() }, signal: AbortSignal.timeout(10000) });
  if (!res.ok) throw new Error(res.status === 401 ? 'clé refusée' : `réponse ${res.status}`);
  return res.json();
}

/* ---------- État de la synchronisation (affiché dans la barre latérale) ---------- */
export const sync = { state: 'local', pending: 0, lastSync: '', error: '', email: '' };
const statusListeners = new Set();
export const onSyncStatus = (fn) => { statusListeners.add(fn); fn(sync); };
function setStatus(patch) {
  Object.assign(sync, patch, { pending: queue.size });
  statusListeners.forEach((fn) => fn(sync));
}

/* ---------- Moteur de synchronisation ---------- */
let user = null;
let snapshot = new Map(); // clé « collection/id » → JSON de la dernière version connue du serveur
let queue = new Map(); // clé → { collection, id, data, deleted }
let channel = null;
let flushing = false;
let flushTimer = 0;
let retryDelay = 2000;
let lastPull = 0;

const qKey = () => `gc_queue:${user.id}`;
const persistQueue = () => localStorage.setItem(qKey(), JSON.stringify([...queue.values()]));

/** Tous les enregistrements de l'application, sous forme clé → données. */
function records(d = db) {
  const out = new Map();
  for (const col of COLLECTIONS) for (const item of d[col] || []) if (item?.id) out.set(`${col}/${item.id}`, item);
  const { gistToken, ...settings } = d.settings || {};
  out.set('meta/settings', settings);
  out.set('meta/counters', d.counters || {});
  return out;
}

/** Compare l'état local avec le serveur et met les écarts en file d'envoi. */
function diff() {
  if (!user) return;
  const now = records();
  let changed = false;
  for (const [key, val] of now) {
    const json = JSON.stringify(val);
    if (snapshot.get(key) !== json) {
      const [collection, id] = split(key);
      queue.set(key, { collection, id, data: val, deleted: false });
      snapshot.set(key, json);
      changed = true;
    }
  }
  for (const key of [...snapshot.keys()]) {
    if (!now.has(key)) {
      const [collection, id] = split(key);
      queue.set(key, { collection, id, data: {}, deleted: true });
      snapshot.delete(key);
      changed = true;
    }
  }
  if (changed) { persistQueue(); setStatus({}); scheduleFlush(300); }
}
const split = (key) => { const i = key.indexOf('/'); return [key.slice(0, i), key.slice(i + 1)]; };

function scheduleFlush(ms) {
  clearTimeout(flushTimer);
  flushTimer = setTimeout(flush, ms);
}

/** Envoie la file d'attente au serveur, par lots. */
export async function flush() {
  if (!user || !sb || flushing || !queue.size) { if (user && !queue.size && sync.state === 'syncing') setStatus({ state: 'ok' }); return; }
  if (!navigator.onLine) return setStatus({ state: 'offline' });
  flushing = true;
  setStatus({ state: 'syncing', error: '' });
  try {
    while (queue.size) {
      const batch = [...queue.entries()].slice(0, 500);
      const rows = batch.map(([, o]) => ({ user_id: user.id, collection: o.collection, id: o.id, data: o.data, deleted: o.deleted }));
      const { error } = await sb.from('records').upsert(rows, { onConflict: 'user_id,collection,id' });
      if (error) throw error;
      // On ne retire que ce qui n'a pas été modifié pendant l'envoi.
      for (const [key, op] of batch) if (queue.get(key) === op) queue.delete(key);
      persistQueue();
    }
    retryDelay = 2000;
    setStatus({ state: 'ok', lastSync: new Date().toISOString() });
  } catch (e) {
    console.error('Synchronisation', e);
    setStatus({ state: navigator.onLine ? 'error' : 'offline', error: e.message || String(e) });
    scheduleFlush(retryDelay);
    retryDelay = Math.min(retryDelay * 2, 60000);
  } finally {
    flushing = false;
  }
}

/** Télécharge toutes les données du compte. */
async function fetchAll() {
  const rows = [];
  for (let from = 0; ; from += PAGE) {
    const { data, error } = await sb.from('records').select('collection,id,data,deleted')
      .order('collection').order('id').range(from, from + PAGE - 1);
    if (error) throw error;
    rows.push(...data);
    if (data.length < PAGE) break;
  }
  return rows;
}

/** Remplace la copie locale par l'état du serveur, puis réapplique les modifications encore en attente. */
export async function pull() {
  if (!user || !sb || !navigator.onLine) return false;
  setStatus({ state: 'syncing', error: '' });
  try {
    const rows = await fetchAll();
    const data = { settings: { ...DEFAULT_SETTINGS }, counters: {} };
    for (const c of COLLECTIONS) data[c] = [];
    const snap = new Map();
    for (const r of rows) {
      if (r.deleted) continue;
      const key = `${r.collection}/${r.id}`;
      snap.set(key, JSON.stringify(r.data));
      place(data, r.collection, r.id, r.data);
    }
    // Les modifications locales pas encore envoyées l'emportent.
    for (const [key, op] of queue) {
      if (op.deleted) { snap.delete(key); unplace(data, op.collection, op.id); } else { snap.set(key, JSON.stringify(op.data)); place(data, op.collection, op.id, op.data); }
    }
    const keepGist = db.settings?.gistToken;
    snapshot = snap;
    setDb({ ...data, settings: { ...data.settings, gistToken: keepGist || '' } });
    lastPull = Date.now();
    setStatus({ state: queue.size ? 'syncing' : 'ok', lastSync: new Date().toISOString() });
    if (queue.size) scheduleFlush(50);
    return rows.length;
  } catch (e) {
    console.error('Téléchargement', e);
    setStatus({ state: navigator.onLine ? 'error' : 'offline', error: e.message || String(e) });
    return false;
  }
}

function place(data, collection, id, value) {
  if (collection === 'meta') {
    if (id === 'settings') data.settings = { ...DEFAULT_SETTINGS, ...value };
    if (id === 'counters') data.counters = value || {};
    return;
  }
  if (!COLLECTIONS.includes(collection)) return;
  const list = data[collection] || (data[collection] = []);
  const i = list.findIndex((x) => x.id === id);
  if (i >= 0) list[i] = value; else list.push(value);
}
function unplace(data, collection, id) {
  if (COLLECTIONS.includes(collection)) data[collection] = (data[collection] || []).filter((x) => x.id !== id);
}

/** Changement reçu d'un autre appareil. */
let remoteTimer = 0;
function onRemote(payload) {
  const r = payload.new;
  if (!r?.collection) return;
  const key = `${r.collection}/${r.id}`;
  if (queue.has(key)) return; // une modification locale est en route : elle passera après
  if (r.deleted) {
    if (!snapshot.has(key)) return;
    snapshot.delete(key);
    unplace(db, r.collection, r.id);
  } else {
    const json = JSON.stringify(r.data);
    if (snapshot.get(key) === json) return; // écho de notre propre envoi
    snapshot.set(key, json);
    if (r.collection === 'meta' && r.id === 'settings') db.settings = { ...DEFAULT_SETTINGS, ...r.data, gistToken: db.settings.gistToken || '' };
    else place(db, r.collection, r.id, r.data);
  }
  clearTimeout(remoteTimer);
  remoteTimer = setTimeout(() => { commitRemote(); setStatus({ lastSync: new Date().toISOString() }); }, 150);
}

function subscribe() {
  channel?.unsubscribe();
  channel = sb.channel(`records-${user.id}`)
    .on('postgres_changes', { event: '*', schema: 'public', table: 'records', filter: `user_id=eq.${user.id}` }, onRemote)
    .subscribe();
}

/**
 * Ouvre le compte : copie locale immédiate, puis téléchargement et abonnement aux changements.
 * Retourne { remoteEmpty } pour proposer l'import des données de l'appareil au premier passage.
 */
export async function startAccount(u) {
  user = u;
  localStorage.setItem(LAST_USER, JSON.stringify({ id: u.id, email: u.email || '' }));
  openAccount(u.id);
  try { queue = new Map(JSON.parse(localStorage.getItem(qKey()) || '[]').map((o) => [`${o.collection}/${o.id}`, o])); } catch { queue = new Map(); }
  // Base de comparaison : la copie locale (tout ce qui a changé depuis est déjà dans la file).
  snapshot = new Map([...records()].map(([k, v]) => [k, JSON.stringify(v)]));
  for (const [key, op] of queue) { if (op.deleted) snapshot.delete(key); }
  setSyncHook(diff);
  setStatus({ state: navigator.onLine ? 'syncing' : 'offline', email: u.email || '' });
  let remoteEmpty = false;
  if (sb && navigator.onLine) {
    const n = await pull();
    remoteEmpty = n === 0;
    subscribe();
  }
  window.addEventListener('online', () => { pull().then(() => flush()); });
  window.addEventListener('offline', () => setStatus({ state: 'offline' }));
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible' && Date.now() - lastPull > 60000) pull();
  });
  return { remoteEmpty };
}

/** Dernier compte utilisé sur cet appareil (pour démarrer hors connexion). */
export function lastUser() {
  try { return JSON.parse(localStorage.getItem(LAST_USER) || 'null'); } catch { return null; }
}

export const pendingCount = () => queue.size;

/** Déconnexion : arrête la synchro et efface la copie locale du compte sur cet appareil. */
export async function signOut() {
  channel?.unsubscribe();
  setSyncHook(null);
  if (user) {
    localStorage.removeItem(`gc_data_v1:${user.id}`);
    localStorage.removeItem(qKey());
  }
  localStorage.removeItem(LAST_USER);
  user = null;
  await sb?.auth.signOut().catch(() => {});
}
