// Clients : liste avec soldes, fiche client.
import { $, esc, fmtDate, normalize, debounce, confirmDialog, toast, download, toCSV, todayISO } from '../utils.js';
import { db, get, remove, clientStats, orderCalc, money, statusBadge, payBadge, payLocal, whatsappLink, settings, DOC_TYPES, docCalc, docStamp } from '../store.js';
import { openClientForm, openOrderForm, openPaymentForm } from '../forms.js';
import { printReceipt, printDoc } from '../docs.js';
import { openDocForm } from '../billing.js';

let q = '';
let onlyDebt = false;

export function render(el, route) {
  if (route.id) return renderDetail(el, route.id);
  el.innerHTML = `
  <div class="page-head"><h1>Clients</h1><div class="actions">
    <button class="btn" data-export><i class="i i-download"></i>Export CSV</button><button class="btn primary" data-new><i class="i i-plus"></i>Nouveau client</button></div></div>
  <div class="card"><div class="toolbar">
    <input class="grow" type="search" placeholder="Rechercher un client (nom, téléphone, ville)…" value="${esc(q)}" data-q>
    <label class="inline-check" style="margin:0"><input type="checkbox" data-debt ${onlyDebt ? 'checked' : ''}> Avec solde dû</label></div>
    <div id="clients-list"></div></div>`;
  const box = $('#clients-list', el);
  const draw = () => {
    const nq = normalize(q);
    const rows = db.clients.map((c) => ({ c, s: clientStats(c.id) }))
      .filter(({ c, s }) => (!nq || normalize(`${c.name} ${c.phone} ${c.city} ${c.email}`).includes(nq)) && (!onlyDebt || s.balance > 0.5))
      .sort((a, b) => b.s.balance - a.s.balance || a.c.name.localeCompare(b.c.name));
    box.innerHTML = rows.length ? `<div class="table-wrap"><table><thead><tr><th>Client</th><th>Téléphone</th><th class="hide-sm">Ville</th><th class="right">Commandes</th><th class="right">Total acheté</th><th class="right">Payé</th><th class="right">Solde dû</th><th class="hide-sm">Dernière cmd</th><th></th></tr></thead><tbody>
      ${rows.map(({ c, s }) => `<tr class="clickable" data-id="${c.id}"><td><strong>${esc(c.name)}</strong></td><td>${esc(c.phone || '—')}</td><td class="hide-sm">${esc(c.city || '—')}</td>
        <td class="right">${s.orders}</td><td class="right num">${money(s.total)}</td><td class="right num">${money(s.paid)}</td>
        <td class="right num ${s.balance > 0.5 ? 'warn' : ''}"><strong>${money(s.balance)}</strong></td><td class="hide-sm">${fmtDate(s.last)}</td>
        <td class="right">${c.phone ? `<a class="btn sm wa" href="${whatsappLink(c.phone, `Bonjour ${c.name}, `)}" target="_blank" rel="noopener" data-stop>WhatsApp</a>` : ''}</td></tr>`).join('')}
      </tbody></table></div>` : '<p class="empty">Aucun client.</p>';
  };
  el.querySelector('[data-q]').addEventListener('input', debounce((e) => { q = e.target.value; draw(); }, 150));
  el.querySelector('[data-debt]').addEventListener('change', (e) => { onlyDebt = e.target.checked; draw(); });
  el.querySelector('[data-new]').onclick = () => openClientForm({}, (c) => (location.hash = `#/clients/${c.id}`));
  el.querySelector('[data-export]').onclick = () => download(`clients-${todayISO()}.csv`, toCSV(db.clients.map((c) => {
    const s = clientStats(c.id);
    return { Nom: c.name, Telephone: c.phone || '', Email: c.email || '', Ville: c.city || '', Adresse: c.address || '', Commandes: s.orders, 'Total achete': s.total, Paye: s.paid, 'Solde du': s.balance };
  })), 'text/csv;charset=utf-8');
  box.addEventListener('click', (e) => {
    if (e.target.closest('[data-stop]')) return;
    const tr = e.target.closest('tr[data-id]');
    if (tr) location.hash = `#/clients/${tr.dataset.id}`;
  });
  draw();
}

function renderDetail(el, id) {
  const c = get('clients', id);
  if (!c) { el.innerHTML = '<div class="alert danger">Client introuvable. <a href="#/clients">Retour</a></div>'; return; }
  const s = clientStats(id);
  const orders = db.orders.filter((o) => o.clientId === id).sort((a, b) => (b.date || '').localeCompare(a.date || ''));
  const docs = db.docs.filter((d) => d.clientId === id).sort((a, b) => (b.date + b.ref).localeCompare(a.date + a.ref));
  const pays = db.payments.filter((p) => p.type === 'client' && (p.clientId === id || orders.some((o) => o.id === p.orderId))).sort((a, b) => (b.date || '').localeCompare(a.date || ''));
  const debtText = `Bonjour ${c.name}, petit rappel : il reste ${money(s.balance)} à régler sur vos commandes. Merci ! — ${settings().businessName}`;

  el.innerHTML = `
  <div class="page-head"><a class="btn ghost icon back" href="#/clients" aria-label="Retour"><i class="i i-back"></i></a><h1>${esc(c.name)}</h1>
    <div class="actions">
      ${c.phone ? `<a class="btn wa" target="_blank" rel="noopener" href="${whatsappLink(c.phone, s.balance > 0.5 ? debtText : `Bonjour ${c.name}, `)}"><span class="dot"></span>WhatsApp${s.balance > 0.5 ? ' (relance)' : ''}</a>` : ''}
      <button class="btn" data-act="edit"><i class="i i-pencil"></i>Modifier</button><button class="btn danger" data-act="del" aria-label="Supprimer" title="Supprimer"><i class="i i-trash"></i></button>
      <button class="btn primary" data-act="order"><i class="i i-plus"></i>Commande</button></div></div>
  <div class="kpis auto">
    <div class="card kpi"><div class="label">Commandes</div><div class="value">${s.orders}</div></div>
    <div class="card kpi"><div class="label">Total acheté</div><div class="value num">${money(s.total)}</div></div>
    <div class="card kpi"><div class="label">Total payé</div><div class="value num">${money(s.paid)}</div></div>
    <div class="card kpi"><div class="label">Solde dû</div><div class="value num">${money(s.balance)}</div></div>
    <div class="card kpi"><div class="label">Bénéfice généré</div><div class="value num">${money(s.profit)}</div></div>
  </div>
  <div class="grid grid-3">
    <div class="card"><h3>Coordonnées</h3><dl class="dl">
      <dt>Téléphone</dt><dd>${c.phone ? `<a href="tel:${esc(c.phone)}">${esc(c.phone)}</a>` : '—'}</dd>
      <dt>E-mail</dt><dd>${c.email ? `<a href="mailto:${esc(c.email)}">${esc(c.email)}</a>` : '—'}</dd>
      <dt>Ville</dt><dd>${esc(c.city || '—')}</dd><dt>Adresse</dt><dd>${esc(c.address || '—')}</dd>
      <dt>Client depuis</dt><dd>${fmtDate(c.createdAt)}</dd></dl>
      ${c.notes ? `<p style="white-space:pre-wrap;margin-top:10px">${esc(c.notes)}</p>` : ''}</div>
    <div class="card" style="grid-column:span 2"><div class="card-head"><h3>Commandes</h3></div>
      ${orders.length ? `<div class="table-wrap"><table><thead><tr><th>Réf.</th><th>Date</th><th>Statut</th><th>Paiement</th><th class="right">Total</th><th class="right">Reste</th></tr></thead><tbody>
      ${orders.map((o) => { const k = orderCalc(o); return `<tr class="clickable" data-order="${o.id}"><td class="ref">${esc(o.ref)}</td><td>${fmtDate(o.date)}</td><td>${statusBadge(o.status)}</td><td>${payBadge(k)}</td><td class="right num">${money(k.total)}</td><td class="right num">${money(k.balance)}</td></tr>`; }).join('')}
      </tbody></table></div>` : '<p class="empty">Aucune commande.</p>'}</div>
  </div>
  <div class="card" style="margin-top:16px"><div class="card-head"><h3>Paiements reçus</h3><button class="btn sm success" data-act="pay"><i class="i i-plus"></i>Paiement</button></div>
    ${pays.length ? `<div class="table-wrap"><table><thead><tr><th>Date</th><th>Commande</th><th>Nature</th><th>Moyen</th><th class="right">Montant</th><th></th></tr></thead><tbody>
    ${pays.map((p) => `<tr><td>${fmtDate(p.date)}</td><td>${p.orderId ? `<a href="#/orders/${p.orderId}">${esc(get('orders', p.orderId)?.ref || '')}</a>` : '—'}</td><td>${esc(p.kind || '')}</td><td>${esc(p.method)}</td><td class="right num">${money(payLocal(p))}</td><td class="right"><button class="btn ghost sm" data-receipt="${p.id}" title="Reçu" aria-label="Reçu"><i class="i i-receipt"></i></button></td></tr>`).join('')}
    </tbody></table></div>` : '<p class="empty">Aucun paiement.</p>'}</div>
  <div class="card" style="margin-top:16px"><div class="card-head"><h3>Factures et reçus</h3>
    <div class="toolbar" style="margin:0"><button class="btn sm" data-doc-new="proforma"><i class="i i-plus"></i>Proforma</button><button class="btn sm" data-doc-new="facture"><i class="i i-plus"></i>Facture</button><button class="btn sm" data-doc-new="recu"><i class="i i-plus"></i>Reçu</button></div></div>
    ${docs.length ? `<div class="table-wrap"><table><thead><tr><th>Numéro</th><th>Type</th><th>Date</th><th class="right">Montant</th><th>État</th><th></th></tr></thead><tbody>
    ${docs.map((d) => `<tr class="clickable" data-doc="${d.id}"><td class="ref">${esc(d.ref)}</td><td>${DOC_TYPES[d.type].label}</td><td>${fmtDate(d.date)}</td><td class="right num">${money(docCalc(d).total)}</td><td>${docStamp(d)}</td>
      <td class="right"><button class="btn ghost sm icon" data-doc-print="${d.id}" title="Imprimer" aria-label="Imprimer"><i class="i i-printer"></i></button></td></tr>`).join('')}
    </tbody></table></div>` : '<p class="empty">Aucun document.</p>'}</div>`;

  el.addEventListener('click', async (e) => {
    const t = e.target.closest('[data-act],[data-order],[data-receipt],[data-doc],[data-doc-new],[data-doc-print]');
    if (!t) return;
    if (t.dataset.docPrint) return printDoc(get('docs', t.dataset.docPrint));
    if (t.dataset.docNew) return openDocForm({ type: t.dataset.docNew, clientId: id });
    if (t.dataset.doc) return openDocForm(get('docs', t.dataset.doc));
    if (t.dataset.order) location.hash = `#/orders/${t.dataset.order}`;
    if (t.dataset.receipt) printReceipt(get('payments', t.dataset.receipt));
    const a = t.dataset.act;
    if (a === 'edit') openClientForm(c);
    if (a === 'order') openOrderForm(null, { clientId: id, onSaved: (o) => (location.hash = `#/orders/${o.id}`) });
    if (a === 'pay') {
      const open = orders.find((o) => orderCalc(o).balance > 0.5 && o.status !== 'annulee');
      openPaymentForm({ type: 'client', clientId: id, orderId: open?.id });
    }
    if (a === 'del') {
      if (orders.length) return toast('Ce client a des commandes : supprimez-les d\'abord.', 'error');
      if (await confirmDialog(`Supprimer le client ${esc(c.name)} ?`)) { remove('clients', id); location.hash = '#/clients'; }
    }
  });
}
