// Point d'entrée : routeur, mise en page, verrouillage, thème.
import { $, $$, esc, sha256, toast, daysBetween, todayISO, confirmDialog } from './utils.js';
import { db, onChange, settings, orderCalc, legacyData, replaceAll } from './store.js';
import * as cloud from './cloud.js';
import { setupScreen, loginScreen, newPasswordScreen, loadingScreen, frError } from './auth.js';
import * as dashboard from './views/dashboard.js';
import * as orders from './views/orders.js';
import * as clients from './views/clients.js';
import * as suppliers from './views/suppliers.js';
import * as shipments from './views/shipments.js';
import * as payments from './views/payments.js';
import * as billing from './views/billing.js';
import * as calculator from './views/calculator.js';
import * as reports from './views/reports.js';
import * as settingsView from './views/settings.js';

const ROUTES = [
  { path: 'dashboard', label: 'Tableau de bord', ico: 'dashboard', view: dashboard },
  { path: 'orders', label: 'Commandes', ico: 'package', view: orders, badge: () => db.orders.filter((o) => orderCalc(o).overdue).length },
  { path: 'clients', label: 'Clients', ico: 'users', view: clients },
  { path: 'suppliers', label: 'Fournisseurs Chine', ico: 'factory', view: suppliers },
  { path: 'shipments', label: 'Expéditions', ico: 'ship', view: shipments },
  { path: 'payments', label: 'Paiements & caisse', ico: 'wallet', view: payments },
  { path: 'billing', label: 'Factures et reçus', ico: 'receipt', view: billing },
  { path: 'calculator', label: 'Calculateur de prix', ico: 'calculator', view: calculator },
  { path: 'reports', label: 'Rapports', ico: 'chart', view: reports },
  { path: 'settings', label: 'Paramètres', ico: 'settings', view: settingsView },
];

function parseHash() {
  const [pathPart, qs = ''] = location.hash.replace(/^#\/?/, '').split('?');
  const [path, ...rest] = pathPart.split('/');
  return { path: path || 'dashboard', id: rest.length ? decodeURIComponent(rest.join('/')) : '', query: new URLSearchParams(qs) };
}

export function navigate(hash) {
  if (location.hash === hash) render();
  else location.hash = hash;
}

function renderNav() {
  const { path } = parseHash();
  $('#nav').innerHTML = ROUTES.map((r) => {
    const n = r.badge?.() || 0;
    return `<a href="#/${r.path}" class="${r.path === path ? 'active' : ''}"><span class="ico"><i class="i i-${r.ico}"></i></span>${esc(r.label)}${n ? `<span class="count" title="${n} en retard">${n}</span>` : ''}</a>`;
  }).join('');
  const name = settings().businessName || 'Gestion Commandes';
  $('#brand-name').textContent = name;
  $('#brand-logo').textContent = name.trim().charAt(0).toUpperCase() || 'G';
}

let scrollKey = '';
function render() {
  const route = parseHash();
  const r = ROUTES.find((x) => x.path === route.path) || ROUTES[0];
  renderNav();
  $('#page-title').textContent = r.label;
  document.title = `${r.label} · ${settings().businessName || 'Gestion Commandes'}`;
  const old = $('#view');
  const el = document.createElement('div');
  el.id = 'view';
  old.replaceWith(el);
  const key = location.hash;
  const y = key === scrollKey ? window.scrollY : 0;
  try {
    r.view.render(el, route);
  } catch (e) {
    console.error(e);
    el.innerHTML = `<div class="alert danger">Erreur d'affichage : ${esc(e.message)}</div>`;
  }
  window.scrollTo(0, y);
  scrollKey = key;
  $('#sidebar').classList.remove('open');
  backupReminder();
}

function backupReminder() {
  const s = settings();
  const box = $('#backup-banner');
  const hasData = db.orders.length > 0;
  const days = s.lastBackup ? daysBetween(s.lastBackup, todayISO()) : 999;
  const online = cloud.sync.state !== 'local';
  // En ligne, les données sont sur Supabase : un rappel mensuel suffit (le plan gratuit n'a pas de sauvegarde automatique).
  if (hasData && days >= (online ? 30 : 7) && !sessionStorage.getItem('gc_hide_backup')) {
    box.innerHTML = `<div class="alert warn">${s.lastBackup ? `Dernière copie de sauvegarde il y a ${days} jours.` : 'Aucune copie de sauvegarde téléchargée.'} ${online ? 'Vos données sont dans votre compte en ligne : gardez aussi une copie de temps en temps.' : 'Vos données sont stockées dans ce navigateur : pensez à les sauvegarder.'}
      <a class="btn sm" href="#/settings">Sauvegarder</a><button class="btn sm ghost" data-hide-backup>Plus tard</button></div>`;
  } else box.innerHTML = '';
}

function applyTheme() {
  const t = settings().theme;
  const dark = t === 'dark' || (t === 'auto' && matchMedia('(prefers-color-scheme: dark)').matches);
  document.documentElement.dataset.theme = dark ? 'dark' : 'light';
}

async function lockScreen() {
  const hash = settings().pinHash;
  if (!hash || sessionStorage.getItem('gc_unlocked') === hash) return;
  const lock = document.createElement('div');
  lock.className = 'lock';
  lock.innerHTML = `<form class="card"><div class="brand-logo"><i class="i i-lock"></i></div>
    <h2>${esc(settings().businessName)}</h2><p class="muted">Entrez votre code PIN</p>
    <input type="password" inputmode="numeric" autocomplete="current-password" required>
    <button class="btn primary" style="width:100%">Déverrouiller</button></form>`;
  document.body.appendChild(lock);
  const input = $('input', lock);
  input.focus();
  await new Promise((resolve) => {
    $('form', lock).addEventListener('submit', async (e) => {
      e.preventDefault();
      if ((await sha256(input.value)) === hash) {
        sessionStorage.setItem('gc_unlocked', hash);
        lock.remove();
        resolve();
      } else {
        input.value = '';
        toast('Code incorrect', 'error');
      }
    });
  });
}

function bindGlobal() {
  window.addEventListener('hashchange', render);
  onChange(() => { applyTheme(); render(); });
  matchMedia('(prefers-color-scheme: dark)').addEventListener('change', applyTheme);
  $('#menu-btn').addEventListener('click', () => $('#sidebar').classList.toggle('open'));
  document.addEventListener('click', (e) => {
    if (e.target.closest('[data-hide-backup]')) { sessionStorage.setItem('gc_hide_backup', '1'); backupReminder(); }
  });
  const search = $('#global-search');
  search.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') navigate(`#/orders?q=${encodeURIComponent(search.value.trim())}`);
  });
  document.addEventListener('keydown', (e) => {
    if (e.key === '/' && !e.target.closest('input,textarea,select')) { e.preventDefault(); search.focus(); }
  });
}

/* ---------- Pied de la barre latérale : état de la synchronisation ---------- */
function renderSyncStatus(st) {
  const foot = $('.sidebar-foot');
  if (!foot) return;
  if (st.state === 'local') {
    foot.innerHTML = 'Données sur cet appareil · <a href="#/settings">Connecter un compte</a>';
    return;
  }
  const label = {
    ok: 'Synchronisé',
    syncing: st.pending ? `Envoi de ${st.pending} modification${st.pending > 1 ? 's' : ''}` : 'Synchronisation',
    offline: st.pending ? `Hors ligne · ${st.pending} en attente` : 'Hors ligne',
    error: 'Erreur de synchronisation',
  }[st.state] || '';
  foot.innerHTML = `<div class="sync sync-${st.state}" title="${esc(st.error || '')}"><span class="dot"></span>${label}</div><div class="sync-user">${esc(st.email)}</div>`;
}

/** Connexion au compte Supabase. Retourne false si l'application reste en mode local. */
async function connect() {
  let cfg = cloud.getConfig();
  if (!cfg) {
    if (localStorage.getItem('gc_local_mode')) return false;
    if ((await setupScreen()) === 'local') return false;
    cfg = cloud.getConfig();
  }
  const recovering = /type=recovery/.test(location.hash);
  try {
    await cloud.initClient(cfg);
  } catch (e) {
    // Bibliothèque injoignable (hors ligne au tout premier lancement) : on rouvre le dernier compte en local.
    const last = cloud.lastUser();
    if (last) { await cloud.startAccount(last); toast('Hors ligne : vos modifications seront envoyées au retour du réseau'); return true; }
    toast(`Connexion impossible : ${frError(e)}`, 'error');
    return false;
  }
  let { data: { session } } = await cloud.sb.auth.getSession();
  if (recovering && session) {
    await newPasswordScreen(cloud.sb);
    history.replaceState(null, '', location.pathname + '#/dashboard');
  }
  let user = session?.user;
  if (!user && !navigator.onLine && cloud.lastUser()) user = cloud.lastUser();
  if (!user) user = await loginScreen(cloud.sb, { businessName: settings().businessName });
  if (/access_token|type=/.test(location.hash)) history.replaceState(null, '', location.pathname + '#/dashboard');

  const done = loadingScreen('Chargement de vos données');
  const { remoteEmpty } = await cloud.startAccount(user);
  done();
  // Premier passage sur un compte vide : proposer d'y verser les données déjà présentes sur cet appareil.
  const legacy = remoteEmpty && !db.orders.length && legacyData();
  if (legacy && (await confirmDialog(`Votre compte est vide. Importer les données déjà enregistrées sur cet appareil (${legacy.orders.length} commandes, ${legacy.clients.length} clients) ?`, { okLabel: 'Importer', danger: false }))) {
    replaceAll(legacy);
    toast('Données importées dans votre compte', 'success');
  }
  cloud.sb.auth.onAuthStateChange((event) => {
    if (event === 'SIGNED_OUT') location.reload();
  });
  return true;
}

async function start() {
  applyTheme();
  cloud.onSyncStatus(renderSyncStatus);
  await connect();
  applyTheme();
  await lockScreen();
  bindGlobal();
  if (!location.hash) location.hash = '#/dashboard';
  render();
  if ('serviceWorker' in navigator && location.protocol.startsWith('http')) {
    navigator.serviceWorker.register('./sw.js').catch(() => {});
  }
}

start();
