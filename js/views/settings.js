// Paramètres : entreprise, devise & taux, tarifs, compte en ligne, sécurité, sauvegardes.
import { $, esc, num, todayISO, formData, options, toast, confirmDialog, download, readFile, sha256 } from '../utils.js';
import { db, settings, updateSettings, replaceAll, loadDemo, CURRENCIES } from '../store.js';
import { updateRates } from './calculator.js';
import * as cloud from '../cloud.js';
import { frError } from '../auth.js';

export function render(el, route) {
  const s = settings();
  if (route.query.get('demo') === '1' && !db.orders.length) {
    loadDemo();
    toast('Données de démonstration chargées', 'success');
    location.hash = '#/dashboard';
    return;
  }
  const f = (label, name, type = 'text', extra = '', cls = '') => `<div class="field ${cls}"><label>${label}</label><input type="${type}" ${type === 'number' ? 'step="any"' : ''} name="${name}" value="${esc(s[name])}" ${extra}></div>`;
  el.innerHTML = `
  <div class="page-head"><h1>Paramètres</h1></div>
  <form id="f-settings">
  <div class="grid grid-2">
    <div class="card"><h3>Mon entreprise</h3><div class="form-grid">
      ${f('Nom commercial', 'businessName', 'text', 'required', 'span-2')}
      ${f('Responsable', 'ownerName')}${f('Téléphone', 'phone', 'tel')}${f('E-mail', 'email', 'email')}${f('Adresse', 'address')}
      <div class="field span-all"><label>Mention en bas des factures</label><textarea name="invoiceNotes">${esc(s.invoiceNotes)}</textarea></div>
      ${f('Préfixe commandes', 'orderPrefix')}${f('Préfixe lots', 'shipmentPrefix')}
    </div></div>
    <div class="card"><h3>Factures, proformas et reçus</h3><div class="form-grid">
      ${f('Préfixe factures', 'invoicePrefix')}${f('Préfixe proformas', 'proformaPrefix')}${f('Préfixe reçus', 'receiptPrefix')}
      ${f('Validité des proformas (jours)', 'proformaValidityDays', 'number')}${f('Échéance des factures (jours, 0 = aucune)', 'invoiceDueDays', 'number')}
      <div class="field span-all"><label>Conditions de paiement (imprimées sur les proformas)</label><textarea name="paymentTerms">${esc(s.paymentTerms)}</textarea></div>
      <p class="hint span-all" style="margin:0">Numérotation continue par année, par exemple ${esc(s.invoicePrefix)}-${new Date().getFullYear()}-0001. Un numéro attribué n’est jamais réutilisé, même si le document est annulé.</p>
    </div></div>

    <div class="card"><h3>Devise & taux de change</h3><div class="form-grid">
      <div class="field"><label>Devise locale</label><select name="currency">${options(CURRENCIES.map((c) => ({ id: c.code, label: `${c.code} (${c.symbol})` })), s.currency)}</select></div>
      ${f('Symbole affiché', 'currencySymbol')}${f('Décimales', 'decimals', 'number', 'min="0" max="3"')}
      ${f('1 ¥ CNY = ? (devise locale)', 'rateCNY', 'number', 'required min="0"')}${f('1 $ USD = ? (devise locale)', 'rateUSD', 'number', 'min="0"')}
      <div class="field" style="align-self:end"><button type="button" class="btn" data-rates><i class="i i-refresh"></i>Taux du jour en ligne</button></div>
    </div><p class="hint">Le taux est mémorisé dans chaque commande à sa création : changer le taux ici n'altère pas les commandes passées.</p></div>

    <div class="card"><h3>Tarifs transport & marges</h3><div class="form-grid">
      ${f('Aérien (par kg)', 'airRatePerKg', 'number')}${f('Express (par kg)', 'expressRatePerKg', 'number')}${f('Maritime (par m³)', 'seaRatePerCbm', 'number')}
      ${f('Marge par défaut (%)', 'defaultMargin', 'number')}${f('Délai de livraison par défaut (jours)', 'defaultLeadDays', 'number')}
    </div></div>

    <div class="card"><h3>Message WhatsApp</h3>
      <div class="field"><label>Modèle de message envoyé au client</label><textarea name="whatsappTemplate" rows="7">${esc(s.whatsappTemplate)}</textarea></div>
      <p class="hint">Variables : {client} {ref} {statut} {total} {paye} {reste} {date} {suivi} {entreprise}</p>
      <div class="field"><label>Thème</label><select name="theme">${options([{ id: 'auto', label: 'Automatique' }, { id: 'light', label: 'Clair' }, { id: 'dark', label: 'Sombre' }], s.theme)}</select></div></div>
  </div>
  <div class="toolbar" style="margin-top:16px"><button class="btn primary">Enregistrer les paramètres</button></div>
  </form>

  <div class="grid grid-2" style="margin-top:16px">
    <div class="card"><h3>Sauvegarde & restauration</h3>
      <p class="muted">${cloud.sync.state === 'local' ? 'Vos données sont enregistrées <strong>uniquement dans ce navigateur</strong>. Exportez' : 'Vos données sont dans votre compte en ligne. Exportez aussi'} régulièrement une sauvegarde (fichier .json) et gardez-la en lieu sûr (Google Drive, e-mail…).</p>
      <p>Dernière sauvegarde : <strong>${s.lastBackup ? esc(s.lastBackup) : 'jamais'}</strong> · ${db.orders.length} commandes, ${db.clients.length} clients, ${db.payments.length} paiements.</p>
      <div class="toolbar"><button class="btn primary" data-export><i class="i i-download"></i>Télécharger une sauvegarde</button>
        <label class="btn" style="margin:0;color:var(--text)"><i class="i i-upload"></i>Restaurer un fichier<input type="file" accept=".json,application/json" data-import hidden></label></div></div>

    ${accountCard()}

    <div class="card"><h3>Sécurité</h3>
      <p class="muted">Un code PIN est demandé à l'ouverture de l'application (protection simple de l'écran sur cet appareil).</p>
      <form id="f-pin" class="toolbar"><input type="password" inputmode="numeric" name="pin" placeholder="Nouveau code PIN" style="max-width:200px" autocomplete="new-password">
        <button class="btn">${s.pinHash ? 'Changer le PIN' : 'Activer le PIN'}</button>${s.pinHash ? '<button type="button" class="btn danger" data-nopin>Désactiver</button>' : ''}</form></div>

    <div class="card"><h3>Données</h3>
      <div class="toolbar"><button class="btn" data-demo>Charger des données de démonstration</button><button class="btn danger" data-reset>Tout effacer</button></div>
      <p class="hint">Les données de démo remplacent les données actuelles.</p></div>
  </div>`;

  $('#f-settings', el).addEventListener('submit', (e) => {
    e.preventDefault();
    const d = formData(e.target);
    ['rateCNY', 'rateUSD', 'decimals', 'airRatePerKg', 'expressRatePerKg', 'seaRatePerCbm', 'defaultMargin', 'defaultLeadDays', 'proformaValidityDays', 'invoiceDueDays'].forEach((k) => { d[k] = num(d[k]); });
    updateSettings(d);
    toast('Paramètres enregistrés', 'success');
  });
  $('[name=currency]', el).addEventListener('change', (e) => {
    const c = CURRENCIES.find((x) => x.code === e.target.value);
    if (c) { el.querySelector('[name=currencySymbol]').value = c.symbol; el.querySelector('[name=decimals]').value = c.decimals; }
  });
  $('#f-pin', el).addEventListener('submit', async (e) => {
    e.preventDefault();
    const pin = e.target.pin.value.trim();
    if (pin.length < 4) return toast('Le PIN doit contenir au moins 4 caractères.', 'error');
    const h = await sha256(pin);
    sessionStorage.setItem('gc_unlocked', h);
    updateSettings({ pinHash: h });
    toast('Code PIN activé', 'success');
  });

  el.addEventListener('click', async (e) => {
    const b = e.target.closest('button');
    if (!b) return;
    if (b.dataset.rates !== undefined) {
      // enregistre d'abord la devise choisie pour interroger le bon taux
      updateSettings({ currency: el.querySelector('[name=currency]').value, currencySymbol: el.querySelector('[name=currencySymbol]').value, decimals: num(el.querySelector('[name=decimals]').value) });
      await updateRates();
    }
    if (b.dataset.export !== undefined) exportBackup();
    if (b.dataset.nopin !== undefined) { updateSettings({ pinHash: '' }); toast('Code PIN désactivé'); }
    if (b.dataset.demo !== undefined && (!db.orders.length || await confirmDialog('Remplacer toutes les données actuelles par les données de démonstration ?'))) { loadDemo(); toast('Démo chargée', 'success'); }
    if (b.dataset.reset !== undefined && await confirmDialog('Effacer TOUTES les données (commandes, clients, paiements…) ? Pensez à exporter une sauvegarde avant.', { okLabel: 'Tout effacer' })) {
      // Les compteurs sont gardés : un numéro de facture déjà émis n'est jamais réutilisé.
      replaceAll({ settings: { ...settings() }, counters: { ...db.counters } });
      toast('Données effacées');
    }
    if (b.dataset.account) accountAction(b.dataset.account);
  });
  el.querySelector('[data-import]').addEventListener('change', async (e) => {
    const file = e.target.files[0];
    if (!file) return;
    try {
      const data = JSON.parse(await readFile(file));
      if (!Array.isArray(data.orders) || !data.settings) throw new Error('format');
      if (!(await confirmDialog(`Restaurer « ${esc(file.name)} » (${data.orders.length} commandes) ? Les données actuelles seront remplacées.`, { okLabel: 'Restaurer' }))) return;
      const keep = { pinHash: settings().pinHash };
      replaceAll({ ...data, settings: { ...data.settings, ...keep } });
      toast('Sauvegarde restaurée', 'success');
    } catch {
      toast('Fichier de sauvegarde invalide.', 'error');
    }
  });
}

function snapshot() {
  const data = structuredClone(db);
  data.settings = { ...data.settings, gistToken: '', pinHash: '' };
  return data;
}

export function exportBackup() {
  download(`sauvegarde-commandes-${todayISO()}.json`, JSON.stringify(snapshot(), null, 1));
  updateSettings({ lastBackup: todayISO() });
  toast('Sauvegarde téléchargée', 'success');
}

/* ---------- Compte en ligne (Supabase) ---------- */
function accountCard() {
  const st = cloud.sync;
  const cfg = cloud.getConfig();
  if (st.state === 'local') {
    return `<div class="card"><h3>Compte en ligne</h3>
      <p class="muted">Enregistrez vos données dans votre projet Supabase pour les retrouver sur tous vos appareils, avec une connexion par e-mail et mot de passe.</p>
      <div class="toolbar"><button class="btn primary" data-account="connect">Connecter Supabase</button></div>
      <p class="hint">Les données déjà présentes sur cet appareil vous seront proposées à l’import après la première connexion.</p></div>`;
  }
  const when = st.lastSync ? new Date(st.lastSync).toLocaleString('fr-FR') : 'pas encore';
  return `<div class="card"><h3>Compte en ligne</h3>
    <dl class="dl" style="margin-bottom:16px">
      <dt>Connecté</dt><dd>${esc(st.email || '—')}</dd>
      <dt>Projet</dt><dd class="mono" style="overflow:hidden;text-overflow:ellipsis">${esc((cfg?.url || '').replace(/^https:\/\//, ''))}</dd>
      <dt>Dernière synchro</dt><dd>${esc(when)}${st.pending ? ` · ${st.pending} en attente` : ''}</dd>
      ${st.error ? `<dt>Erreur</dt><dd class="neg">${esc(frError({ message: st.error }))}</dd>` : ''}
    </dl>
    <div class="toolbar">
      <button class="btn" data-account="sync"><i class="i i-refresh"></i>Synchroniser</button>
      <button class="btn" data-account="password">Changer le mot de passe</button>
      <button class="btn danger" data-account="logout">Se déconnecter</button>
    </div>
    <p class="hint">${cfg?.source === 'appareil' ? 'Projet enregistré sur cet appareil. <button class="btn ghost sm" data-account="forget">Changer de projet</button>' : 'Projet défini dans js/config.js.'}</p></div>`;
}

async function accountAction(action) {
  if (action === 'connect') {
    localStorage.removeItem('gc_local_mode');
    return location.reload();
  }
  if (action === 'sync') {
    await cloud.pull();
    await cloud.flush();
    return toast(cloud.sync.state === 'ok' ? 'Données à jour' : `Synchronisation incomplète : ${frError({ message: cloud.sync.error || 'hors ligne' })}`, cloud.sync.state === 'ok' ? 'success' : 'error');
  }
  if (action === 'password') {
    const { data } = await cloud.sb.auth.getUser();
    const { error } = await cloud.sb.auth.resetPasswordForEmail(data.user.email, { redirectTo: location.origin + location.pathname });
    return toast(error ? frError(error) : `Un lien pour changer le mot de passe a été envoyé à ${data.user.email}`, error ? 'error' : 'success');
  }
  if (action === 'logout') {
    const n = cloud.pendingCount();
    const msg = n
      ? `${n} modification${n > 1 ? 's n’ont' : ' n’a'} pas encore été envoyée${n > 1 ? 's' : ''} (pas de réseau). En vous déconnectant maintenant, ${n > 1 ? 'elles seront perdues' : 'elle sera perdue'}. Se déconnecter quand même ?`
      : 'Se déconnecter ? La copie locale de vos données sera effacée de cet appareil ; elles restent dans votre compte.';
    if (!(await confirmDialog(msg, { okLabel: 'Se déconnecter' }))) return;
    await cloud.signOut();
    return location.reload();
  }
  if (action === 'forget') {
    if (!(await confirmDialog('Oublier ce projet Supabase sur cet appareil ? Vous serez déconnecté et pourrez en saisir un autre.', { okLabel: 'Changer de projet' }))) return;
    await cloud.signOut();
    cloud.clearConfig();
    return location.reload();
  }
}
