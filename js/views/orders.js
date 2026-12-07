// Commandes : liste (tableau / kanban) et fiche détaillée.
import { $, $$, esc, num, sum, fmtDate, todayISO, normalize, debounce, options, download, toCSV, confirmDialog, toast, openModal, formData } from '../utils.js';
import {
  db, get, upsert, remove, orderCalc, orderPayments, money, cny, payLocal, statusBadge, payBadge, statusOf,
  clientName, supplierName, STATUSES, PAY_TYPES, PAY_STATUS, shipModeLabel, whatsappText, whatsappLink, nextRef,
  DOC_TYPES, docCalc, docStamp,
} from '../store.js';
import { openOrderForm, openPaymentForm } from '../forms.js';
import { printOrder, printReceipt, printDoc } from '../docs.js';
import { openDocForm } from '../billing.js';

const state = { q: '', status: '', pay: '', client: '', special: '', from: '', to: '', view: 'table', sort: 'date', dir: -1 };
let lastHash = '';

export function render(el, route) {
  if (route.id) return renderDetail(el, route.id);
  if (location.hash !== lastHash) {
    lastHash = location.hash;
    if (route.query.toString()) Object.assign(state, { q: '', status: '', pay: '', client: '', special: '' });
    if (route.query.get('q') !== null) state.q = route.query.get('q');
    if (route.query.get('status')) state.status = route.query.get('status');
    if (route.query.get('filter')) state.special = route.query.get('filter');
    if (route.query.get('client')) state.client = route.query.get('client');
  }
  el.innerHTML = `
  <div class="page-head"><h1>Commandes</h1>
    <div class="actions">
      <button class="btn" data-export><i class="i i-download"></i>Export CSV</button>
      <button class="btn" data-toggle-view>${state.view === 'table' ? '<i class="i i-columns"></i>Vue Kanban' : '<i class="i i-list"></i>Vue tableau'}</button>
      <button class="btn primary" data-new><i class="i i-plus"></i>Nouvelle commande</button>
    </div></div>
  <div class="card">
    <div class="toolbar">
      <input class="grow" type="search" name="q" placeholder="Rechercher (réf., client, article, suivi…)" value="${esc(state.q)}">
      <select name="status" style="width:auto">${options(STATUSES, state.status, { empty: 'Tous les statuts' })}</select>
      <select name="pay" style="width:auto">${options(Object.entries(PAY_STATUS).map(([id, p]) => ({ id, label: p.label })), state.pay, { empty: 'Tous paiements' })}</select>
      <select name="client" style="width:auto;max-width:180px">${options([...db.clients].sort((a, b) => a.name.localeCompare(b.name)), state.client, { empty: 'Tous les clients' })}</select>
      <select name="special" style="width:auto">${options([{ id: 'active', label: 'En cours' }, { id: 'overdue', label: 'En retard' }, { id: 'balance', label: 'Solde client dû' }, { id: 'supplier', label: 'Fournisseur à payer' }, { id: 'noship', label: 'Sans lot d\'expédition' }], state.special, { empty: 'Tous' })}</select>
      <input type="date" name="from" value="${state.from}" title="Du" style="width:auto"><input type="date" name="to" value="${state.to}" title="Au" style="width:auto">
    </div>
    <div id="orders-list"></div>
  </div>`;

  const list = $('#orders-list', el);
  const refresh = () => (state.view === 'table' ? renderTable(list) : renderKanban(list));
  const onFilter = (e) => {
    if (!e.target.name || !(e.target.name in state)) return;
    state[e.target.name] = e.target.value;
    refresh();
  };
  $('.toolbar', el).addEventListener('input', debounce(onFilter, 150));
  $('.toolbar', el).addEventListener('change', onFilter);
  el.querySelector('[data-new]').onclick = () => openOrderForm(null, { onSaved: (o) => (location.hash = `#/orders/${o.id}`) });
  el.querySelector('[data-toggle-view]').onclick = () => { state.view = state.view === 'table' ? 'kanban' : 'table'; render(el, route); };
  el.querySelector('[data-export]').onclick = exportCSV;
  refresh();
}

function filtered() {
  const q = normalize(state.q);
  return db.orders.map((o) => ({ o, c: orderCalc(o) })).filter(({ o, c }) => {
    if (state.status && o.status !== state.status) return false;
    if (state.pay && c.payStatus !== state.pay) return false;
    if (state.client && o.clientId !== state.client) return false;
    if (state.from && o.date < state.from) return false;
    if (state.to && o.date > state.to) return false;
    if (state.special === 'active' && ['devis', 'livree', 'annulee'].includes(o.status)) return false;
    if (state.special === 'overdue' && !c.overdue) return false;
    if (state.special === 'balance' && (c.cancelled || c.balance <= 0.5)) return false;
    if (state.special === 'supplier' && (c.cancelled || o.status === 'devis' || c.supplierCNYDue <= 0.01)) return false;
    if (state.special === 'noship' && (o.shipmentId || ['devis', 'livree', 'annulee'].includes(o.status))) return false;
    if (q) {
      const hay = normalize([o.ref, clientName(o.clientId), get('clients', o.clientId)?.phone, o.tracking, o.notes, ...(o.items || []).map((i) => `${i.name} ${i.variant} ${supplierName(i.supplierId)}`)].join(' '));
      if (!q.split(/\s+/).every((w) => hay.includes(w))) return false;
    }
    return true;
  });
}

const SORTERS = {
  ref: (r) => r.o.ref, date: (r) => r.o.date || '', client: (r) => clientName(r.o.clientId), status: (r) => STATUSES.findIndex((s) => s.id === r.o.status),
  total: (r) => r.c.total, paid: (r) => r.c.clientPaid, balance: (r) => r.c.balance, profit: (r) => r.c.profit, eta: (r) => r.o.expectedDate || '',
};

function renderTable(box) {
  const rows = filtered().sort((a, b) => {
    const x = SORTERS[state.sort](a), y = SORTERS[state.sort](b);
    return (x > y ? 1 : x < y ? -1 : 0) * state.dir;
  });
  const th = (k, label, cls = '') => `<th class="sortable ${cls}" data-sort="${k}">${label}${state.sort === k ? `<span class="arrow">${state.dir > 0 ? '↑' : '↓'}</span>` : ''}</th>`;
  box.innerHTML = rows.length ? `<div class="table-wrap"><table>
    <thead><tr>${th('ref', 'Réf.')}${th('date', 'Date')}${th('client', 'Client')}<th class="hide-sm">Articles</th>${th('status', 'Statut')}<th>Paiement</th>${th('total', 'Total', 'right')}${th('paid', 'Payé', 'right hide-sm')}${th('balance', 'Reste', 'right')}${th('profit', 'Bénéfice', 'right hide-sm')}${th('eta', 'Livraison', 'hide-sm')}</tr></thead>
    <tbody>${rows.map(({ o, c }) => `<tr class="clickable" data-id="${o.id}">
      <td class="ref">${esc(o.ref)}</td><td class="nowrap">${fmtDate(o.date)}</td><td class="nowrap">${esc(clientName(o.clientId))}</td>
      <td class="hide-sm"><small>${esc((o.items || []).map((i) => i.name).join(', ').slice(0, 60))}</small></td>
      <td>${statusBadge(o.status)}</td>
      <td>${payBadge(c)}<div class="progress" style="margin-top:4px"><span style="width:${c.paidPct}%"></span></div></td>
      <td class="right num">${money(c.total)}</td><td class="right num hide-sm">${money(c.clientPaid)}</td>
      <td class="right num ${c.balance > 0.5 ? 'warn' : ''}">${money(c.balance)}</td>
      <td class="right num hide-sm ${c.profit < 0 ? 'neg' : ''}">${money(c.profit)}</td>
      <td class="hide-sm nowrap ${c.overdue ? 'neg' : ''}">${fmtDate(o.expectedDate)}${c.overdue ? '<span class="late-dot" title="En retard"></span>' : ''}</td></tr>`).join('')}</tbody>
    <tfoot><tr><td colspan="6">${rows.length} commande(s)</td><td class="right num">${money(sum(rows, (r) => r.c.total))}</td><td class="right num hide-sm">${money(sum(rows, (r) => r.c.clientPaid))}</td>
      <td class="right num">${money(sum(rows, (r) => (r.c.cancelled ? 0 : r.c.balance)))}</td><td class="right num hide-sm">${money(sum(rows, (r) => r.c.profit))}</td><td class="hide-sm"></td></tr></tfoot>
  </table></div>` : '<p class="empty">Aucune commande ne correspond aux filtres.</p>';
  box.onclick = (e) => {
    const sortTh = e.target.closest('[data-sort]');
    if (sortTh) {
      const k = sortTh.dataset.sort;
      state.dir = state.sort === k ? -state.dir : -1;
      state.sort = k;
      return renderTable(box);
    }
    const tr = e.target.closest('tr[data-id]');
    if (tr) location.hash = `#/orders/${tr.dataset.id}`;
  };
}

function renderKanban(box) {
  const rows = filtered();
  box.innerHTML = `<div class="kanban">${STATUSES.map((s) => {
    const col = rows.filter((r) => r.o.status === s.id);
    return `<div class="kcol" data-status="${s.id}"><h4><span class="status"><span class="dot" style="background:${s.color}"></span>${esc(s.label)}</span><span class="count">${col.length}</span></h4>
      ${col.map(({ o, c }) => `<div class="kcard" draggable="true" data-id="${o.id}">
        <div class="ref">${esc(o.ref)}${c.overdue ? '<span class="late-dot" title="En retard"></span>' : ''}</div><div>${esc(clientName(o.clientId))}</div>
        <div class="meta">${money(c.total)} · reste ${money(Math.max(0, c.balance))}</div><div style="margin-top:4px">${payBadge(c)}</div></div>`).join('')}
    </div>`;
  }).join('')}</div><p class="hint">Astuce : glissez-déposez une carte pour changer le statut.</p>`;
  let dragId = null;
  box.ondragstart = (e) => { dragId = e.target.closest('.kcard')?.dataset.id; };
  box.ondragover = (e) => { const col = e.target.closest('.kcol'); if (col) { e.preventDefault(); $$('.kcol', box).forEach((c) => c.classList.toggle('over', c === col)); } };
  box.ondrop = (e) => {
    const col = e.target.closest('.kcol');
    $$('.kcol', box).forEach((c) => c.classList.remove('over'));
    if (col && dragId) setStatus(get('orders', dragId), col.dataset.status);
  };
  box.onclick = (e) => { const card = e.target.closest('.kcard'); if (card) location.hash = `#/orders/${card.dataset.id}`; };
}

export function setStatus(o, status, note = '') {
  if (!o || o.status === status) return;
  upsert('orders', { id: o.id, status, history: [...(o.history || []), { date: todayISO(), status, note: note || `Statut : ${statusOf(status).label}` }] });
  toast(`${o.ref} → ${statusOf(status).label}`, 'success');
}

function exportCSV() {
  const rows = filtered().map(({ o, c }) => ({
    Reference: o.ref, Date: o.date, Client: clientName(o.clientId), Telephone: get('clients', o.clientId)?.phone || '',
    Articles: (o.items || []).map((i) => `${i.qty}x ${i.name}`).join(' | '), Statut: statusOf(o.status).label, Paiement: PAY_STATUS[c.payStatus].label,
    'Achat CNY': c.cny, 'Taux CNY': c.rate, 'Cout marchandises': Math.round(c.goodsCost), 'Cout livraison': c.shipCost,
    'Total client': c.total, 'Paye client': c.clientPaid, 'Reste client': c.balance, 'Reste fournisseur CNY': c.supplierCNYDue,
    Benefice: Math.round(c.profit), 'Marge %': c.margin.toFixed(1), 'Livraison prevue': o.expectedDate || '', Suivi: o.tracking || '',
  }));
  download(`commandes-${todayISO()}.csv`, toCSV(rows), 'text/csv;charset=utf-8');
}

/* ================= Fiche commande ================= */
function renderDetail(el, id) {
  const o = get('orders', id);
  if (!o) { el.innerHTML = '<div class="alert danger">Commande introuvable. <a href="#/orders">Retour</a></div>'; return; }
  const c = orderCalc(o);
  const client = get('clients', o.clientId) || {};
  const ship = o.shipping || {};
  const shipment = o.shipmentId ? get('shipments', o.shipmentId) : null;
  const pays = orderPayments(o.id).sort((a, b) => (a.date || '').localeCompare(b.date || ''));
  const flow = STATUSES.filter((s) => s.id !== 'annulee');
  const curIdx = flow.findIndex((s) => s.id === o.status);

  el.innerHTML = `
  <div class="page-head">
    <a class="btn ghost icon back" href="#/orders" aria-label="Retour"><i class="i i-back"></i></a>
    <h1>${esc(o.ref)}</h1>${statusBadge(o.status)} ${payBadge(c)} ${c.overdue ? '<span class="badge red">En retard</span>' : ''}
    <div class="actions">
      <button class="btn" data-act="edit"><i class="i i-pencil"></i>Modifier</button>
      <button class="btn" data-act="print"><i class="i i-printer"></i>Documents</button>
      ${client.phone ? '<button class="btn wa" data-act="wa"><span class="dot"></span>WhatsApp</button>' : ''}
      <button class="btn" data-act="dup" title="Dupliquer">⧉</button>
      <button class="btn danger" data-act="del" title="Supprimer" aria-label="Supprimer"><i class="i i-trash"></i></button>
    </div>
  </div>

  <div class="card" style="margin-bottom:16px"><div class="stepper">
    ${flow.map((s, i) => `<div class="step ${o.status === 'annulee' ? '' : i < curIdx ? 'done' : i === curIdx ? 'current' : ''}" data-status="${s.id}" title="Passer à « ${esc(s.label)} »">${esc(s.label)}</div>`).join('')}
    <div class="step ${o.status === 'annulee' ? 'current' : ''}" data-status="annulee" style="${o.status === 'annulee' ? 'background:var(--danger);border-color:var(--danger)' : ''}">Annulée</div>
  </div></div>

  <div class="grid grid-3">
    <div class="card"><h3>Client</h3><dl class="dl">
      <dt>Nom</dt><dd><a href="#/clients/${client.id}">${esc(client.name || '—')}</a></dd>
      <dt>Téléphone</dt><dd>${client.phone ? `<a href="tel:${esc(client.phone)}">${esc(client.phone)}</a>` : '—'}</dd>
      <dt>Ville</dt><dd>${esc(client.city || '—')}</dd>
      <dt>Commandée le</dt><dd>${fmtDate(o.date)}</dd>
      <dt>Livraison prévue</dt><dd class="${c.overdue ? 'neg' : ''}">${fmtDate(o.expectedDate)}</dd>
      <dt>N° de suivi</dt><dd>${esc(o.tracking || '—')}</dd></dl></div>

    <div class="card"><h3>Côté client</h3>
      <div class="summary-row"><span>Articles</span><span class="num">${money(c.sale)}</span></div>
      <div class="summary-row"><span>Livraison facturée</span><span class="num">${money(ship.charged)}</span></div>
      ${num(o.serviceFee) ? `<div class="summary-row"><span>Frais de service</span><span class="num">${money(o.serviceFee)}</span></div>` : ''}
      ${num(o.discount) ? `<div class="summary-row"><span>Remise</span><span class="num">-${money(o.discount)}</span></div>` : ''}
      <div class="summary-row total"><span>Total</span><span class="num">${money(c.total)}</span></div>
      <div class="summary-row"><span>Payé (${Math.round(c.paidPct)} %)</span><span class="num pos">${money(c.clientPaid)}</span></div>
      <div class="progress"><span style="width:${c.paidPct}%"></span></div>
      <div class="summary-row total"><span>${c.balance < -0.5 ? 'À rembourser' : 'Reste à payer'}</span><span class="num ${Math.abs(c.balance) > 0.5 ? 'warn' : 'pos'}">${money(Math.abs(c.balance))}</span></div>
      <button class="btn success sm" data-pay="client" style="width:100%;margin-top:8px"><i class="i i-plus"></i>Encaisser un paiement</button></div>

    <div class="card"><h3>Coûts & bénéfice</h3>
      <div class="summary-row"><span>Achat fournisseur</span><span class="num">${cny(c.cny + num(o.domesticChinaCNY))}</span></div>
      <div class="summary-row"><span>Payé fournisseur</span><span class="num">${cny(c.supplierPaidCNY)}</span></div>
      <div class="summary-row"><span>Reste fournisseur</span><strong class="num ${c.supplierCNYDue > 0.01 ? 'neg' : 'pos'}">${cny(c.supplierCNYDue)}</strong></div>
      <div class="summary-row"><span>Coût marchandises</span><span class="num">${money(c.goodsCost)}</span></div>
      <div class="summary-row"><span>Coût livraison (payé ${money(c.shippingPaid)})</span><span class="num">${money(c.shipCost)}</span></div>
      ${c.extraCost + c.expensesPaid ? `<div class="summary-row"><span>Autres coûts</span><span class="num">${money(c.extraCost + c.expensesPaid)}</span></div>` : ''}
      <div class="summary-row total"><span>Bénéfice</span><span class="num ${c.profit < 0 ? 'neg' : ''}">${money(c.profit)} <small>(${c.margin.toFixed(1)} %)</small></span></div>
      <div class="toolbar" style="margin:8px 0 0"><button class="btn sm" data-pay="supplier"><i class="i i-plus"></i>Payer fournisseur</button><button class="btn sm" data-pay="shipping"><i class="i i-plus"></i>Frais livraison</button></div></div>
  </div>

  <div class="card" style="margin-top:16px"><div class="card-head"><h3>Articles (${c.qty})</h3><span class="muted">Taux : 1 ¥ = ${c.rate} ${esc(db.settings.currencySymbol)}</span></div>
    <div class="table-wrap"><table><thead><tr><th>Article</th><th>Fournisseur</th><th class="right">Qté</th><th class="right">Prix ¥</th><th class="right">Coût</th><th class="right">Prix vente</th><th class="right">Total vente</th><th class="right">Marge</th></tr></thead><tbody>
    ${(o.items || []).map((i) => { const cost = num(i.unitCNY) * c.rate; const mg = num(i.unitSale) ? ((num(i.unitSale) - cost) / num(i.unitSale)) * 100 : 0; return `<tr>
      <td><strong>${esc(i.name)}</strong>${i.variant ? `<br><small>${esc(i.variant)}</small>` : ''}${i.link ? `<br><a href="${esc(i.link)}" target="_blank" rel="noopener">Lien produit <i class="i i-link"></i></a>` : ''}</td>
      <td>${i.supplierId ? `<a href="#/suppliers/${i.supplierId}">${esc(supplierName(i.supplierId))}</a>` : '—'}</td>
      <td class="right">${esc(i.qty)}</td><td class="right num">${cny(i.unitCNY)}</td><td class="right num">${money(cost)}</td>
      <td class="right num">${money(i.unitSale)}</td><td class="right num">${money(num(i.qty) * num(i.unitSale))}</td><td class="right ${mg >= 0 ? 'pos' : 'neg'}">${mg.toFixed(0)} %</td></tr>`; }).join('')}
    </tbody></table></div></div>

  <div class="grid grid-2" style="margin-top:16px">
    <div class="card"><h3>Livraison</h3><dl class="dl">
      <dt>Mode</dt><dd>${esc(shipModeLabel(ship.mode))}</dd>
      <dt>Poids / volume</dt><dd>${num(ship.weightKg) || '—'} kg · ${num(ship.cbm) || '—'} m³</dd>
      <dt>Frais port Chine</dt><dd>${cny(o.domesticChinaCNY)}</dd>
      <dt>Transport international</dt><dd>${money(ship.intlCost)}</dd>
      <dt>Livraison locale</dt><dd>${money(ship.localCost)}</dd>
      <dt>Facturé au client</dt><dd>${money(ship.charged)}</dd>
      <dt>Lot d'expédition</dt><dd>${shipment ? `<a href="#/shipments/${shipment.id}">${esc(shipment.ref)}</a> · ${esc(shipment.forwarder)}` : '<span class="muted">Non affectée</span>'}</dd></dl>
      ${o.notes ? `<h3 style="margin-top:14px">Notes</h3><p style="white-space:pre-wrap">${esc(o.notes)}</p>` : ''}</div>
    <div class="card"><div class="card-head"><h3>Historique</h3><button class="btn sm" data-act="note"><i class="i i-plus"></i>Note</button></div>
      <ul class="timeline">${[...(o.history || [])].reverse().map((h) => `<li><strong>${fmtDate(h.date)}</strong> — ${statusBadge(h.status)}<br><small>${esc(h.note)}</small></li>`).join('') || '<li class="muted">Aucun historique</li>'}</ul></div>
  </div>

  <div class="card" style="margin-top:16px"><div class="card-head"><h3>Paiements liés</h3>
    <div class="toolbar" style="margin:0"><button class="btn sm success" data-pay="client"><i class="i i-plus"></i>Client</button><button class="btn sm" data-pay="supplier"><i class="i i-plus"></i>Fournisseur</button><button class="btn sm" data-pay="shipping"><i class="i i-plus"></i>Livraison</button><button class="btn sm" data-pay="expense"><i class="i i-plus"></i>Dépense</button></div></div>
    ${pays.length ? `<div class="table-wrap"><table><thead><tr><th>Date</th><th>Type</th><th>Nature / note</th><th>Moyen</th><th class="right">Montant</th><th class="right">≈ ${esc(db.settings.currencySymbol)}</th><th></th></tr></thead><tbody>
    ${pays.map((p) => `<tr><td>${fmtDate(p.date)}</td><td><span class="badge ${PAY_TYPES[p.type].badge}">${PAY_TYPES[p.type].short}</span></td>
      <td>${esc([p.kind, p.type === 'supplier' ? supplierName(p.supplierId) : '', p.note].filter(Boolean).join(' · '))}</td><td>${esc(p.method)}</td>
      <td class="right num">${p.currency === 'CNY' ? cny(p.amount) : p.currency === 'USD' ? '$ ' + p.amount : money(p.amount)}</td><td class="right num">${money(payLocal(p))}</td>
      <td class="right nowrap">${p.type === 'client' ? `<button class="btn ghost sm" data-receipt="${p.id}" title="Reçu" aria-label="Reçu"><i class="i i-receipt"></i></button>` : ''}<button class="btn ghost sm" data-edit-pay="${p.id}" title="Modifier" aria-label="Modifier"><i class="i i-pencil"></i></button><button class="btn ghost sm danger" data-del-pay="${p.id}" title="Supprimer" aria-label="Supprimer"><i class="i i-x"></i></button></td></tr>`).join('')}
    </tbody></table></div>` : '<p class="empty">Aucun paiement enregistré.</p>'}</div>`;

  el.addEventListener('click', async (e) => {
    const b = e.target.closest('[data-act],[data-pay],[data-status],[data-receipt],[data-edit-pay],[data-del-pay]');
    if (!b) return;
    const act = b.dataset.act;
    if (b.dataset.status) {
      if (b.dataset.status === o.status) return;
      if (b.dataset.status === 'annulee' && !(await confirmDialog(`Annuler la commande ${esc(o.ref)} ?`, { okLabel: 'Annuler la commande' }))) return;
      return setStatus(o, b.dataset.status);
    }
    if (b.dataset.pay) return openPaymentForm({ type: b.dataset.pay, orderId: o.id, clientId: o.clientId });
    if (b.dataset.receipt) return printReceipt(get('payments', b.dataset.receipt));
    if (b.dataset.editPay) return openPaymentForm(get('payments', b.dataset.editPay));
    if (b.dataset.delPay) { if (await confirmDialog('Supprimer ce paiement ?')) { remove('payments', b.dataset.delPay); toast('Paiement supprimé'); } return; }
    if (act === 'edit') openOrderForm(o);
    if (act === 'wa') window.open(whatsappLink(client.phone, whatsappText(o)), '_blank', 'noopener');
    if (act === 'print') {
      const issued = db.docs.filter((d) => d.orderId === o.id).sort((a, b) => (b.date + b.ref).localeCompare(a.date + a.ref));
      openModal({
        title: 'Documents de la commande',
        body: `<p class="muted" style="margin-top:0">Une facture ou une proforma reçoit un numéro à sa première impression, puis garde ce numéro et suit la commande. Pour l’envoyer au client, choisissez « Enregistrer au format PDF » dans la fenêtre d’impression.</p>
          <div class="grid grid-3"><button class="btn" data-doc="proforma"><i class="i i-file"></i>Proforma</button><button class="btn primary" data-doc="facture"><i class="i i-receipt"></i>Facture</button><button class="btn" data-doc="livraison"><i class="i i-package"></i>Bon de livraison</button></div>
          ${issued.length ? `<h3 style="margin:24px 0 8px">Déjà émis</h3><ul class="list">${issued.map((d) => `<li><span><span class="ref">${esc(d.ref)}</span> · ${DOC_TYPES[d.type].label}<small>${fmtDate(d.date)} · ${money(docCalc(d).total)}</small></span><span>${docStamp(d)}<button class="btn sm icon" data-reprint="${d.id}" title="Imprimer" aria-label="Imprimer"><i class="i i-printer"></i></button><button class="btn sm" data-open-doc="${d.id}">Modifier</button></span></li>`).join('')}</ul>` : ''}`,
        onMount: (m, close) => m.addEventListener('click', (ev) => {
          const dd = ev.target.closest('[data-doc]');
          if (dd) { close(); printOrder(o, dd.dataset.doc); }
          const rp = ev.target.closest('[data-reprint]');
          if (rp) { close(); printDoc(get('docs', rp.dataset.reprint)); }
          const od = ev.target.closest('[data-open-doc]');
          if (od) { close(); openDocForm(get('docs', od.dataset.openDoc)); }
        }),
      });
    }
    if (act === 'dup') {
      const { id: _id, createdAt, updatedAt, ref, history, shipmentId, tracking, ...rest } = structuredClone(o);
      const copy = upsert('orders', { ...rest, ref: nextRef('order'), date: todayISO(), status: 'devis', tracking: '', shipmentId: '', history: [{ date: todayISO(), status: 'devis', note: `Copie de ${ref}` }] });
      toast(`Commande dupliquée : ${copy.ref}`, 'success');
      location.hash = `#/orders/${copy.id}`;
    }
    if (act === 'del' && await confirmDialog(`Supprimer définitivement ${esc(o.ref)} et ses ${pays.length} paiement(s) ?`, { okLabel: 'Supprimer' })) {
      remove('orders', o.id);
      toast('Commande supprimée');
      location.hash = '#/orders';
    }
    if (act === 'note') openModal({
      title: 'Ajouter une note à l\'historique',
      body: `<form id="f-note"><div class="field"><label>Note</label><textarea name="note" required></textarea></div></form>`,
      footer: '<button class="btn" data-close>Annuler</button><button class="btn primary" form="f-note">Ajouter</button>',
      onMount: (m, close) => $('#f-note', m).addEventListener('submit', (ev) => {
        ev.preventDefault();
        upsert('orders', { id: o.id, history: [...(o.history || []), { date: todayISO(), status: o.status, note: formData(ev.target).note }] });
        close();
      }),
    });
  });
}
