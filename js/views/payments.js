// Journal des paiements (caisse) : encaissements clients, fournisseurs, livraison, dépenses.
import { $, esc, sum, fmtDate, todayISO, monthKey, options, normalize, debounce, confirmDialog, toast, download, toCSV } from '../utils.js';
import { db, get, remove, money, cny, payLocal, clientName, supplierName, PAY_TYPES, PAY_METHODS } from '../store.js';
import { openPaymentForm } from '../forms.js';
import { printReceipt } from '../docs.js';

const state = { type: '', method: '', from: '', to: '', q: '' };

export function render(el) {
  if (!state.from && !state.to) state.from = `${monthKey(todayISO())}-01`;
  el.innerHTML = `
  <div class="page-head"><h1>Paiements & caisse</h1><div class="actions">
    <button class="btn" data-export><i class="i i-download"></i>Export CSV</button>
    <button class="btn" data-new="expense"><i class="i i-plus"></i>Dépense</button><button class="btn" data-new="supplier"><i class="i i-plus"></i>Fournisseur</button>
    <button class="btn primary" data-new="client"><i class="i i-plus"></i>Encaissement</button></div></div>
  <div class="card"><div class="toolbar">
    <input class="grow" type="search" name="q" placeholder="Rechercher (client, commande, note, réf.)…" value="${esc(state.q)}">
    <select name="type" style="width:auto">${options(Object.entries(PAY_TYPES).map(([id, t]) => ({ id, label: t.label })), state.type, { empty: 'Tous les types' })}</select>
    <select name="method" style="width:auto">${options(PAY_METHODS, state.method, { empty: 'Tous moyens' })}</select>
    <input type="date" name="from" value="${state.from}" style="width:auto"><input type="date" name="to" value="${state.to}" style="width:auto">
    <button class="btn sm ghost" data-all>Toute la période</button></div>
    <div id="pay-sum"></div><div id="pay-list"></div></div>`;

  const draw = () => {
    const nq = normalize(state.q);
    const rows = db.payments.filter((p) => (!state.type || p.type === state.type) && (!state.method || p.method === state.method)
      && (!state.from || p.date >= state.from) && (!state.to || p.date <= state.to)
      && (!nq || normalize([clientName(p.clientId), supplierName(p.supplierId), get('orders', p.orderId)?.ref, p.note, p.reference, p.kind].join(' ')).includes(nq)))
      .sort((a, b) => (b.date + b.createdAt).localeCompare(a.date + a.createdAt));
    const by = (t) => sum(rows.filter((p) => p.type === t), payLocal);
    const inn = by('client'), out = by('supplier') + by('shipping') + by('expense');
    const byMethod = {};
    rows.forEach((p) => { byMethod[p.method] = (byMethod[p.method] || 0) + (p.type === 'client' ? 1 : -1) * payLocal(p); });
    $('#pay-sum', el).innerHTML = `<div class="kpis auto">
      <div class="card kpi"><div class="label">Encaissé clients</div><div class="value num">${money(inn)}</div></div>
      <div class="card kpi"><div class="label">Payé fournisseurs</div><div class="value num">${money(by('supplier'))}</div><div class="sub">${cny(sum(rows.filter((p) => p.type === 'supplier' && p.currency === 'CNY'), (p) => p.amount))} réglés en ¥</div></div>
      <div class="card kpi"><div class="label">Livraison / transit</div><div class="value num">${money(by('shipping'))}</div></div>
      <div class="card kpi"><div class="label">Autres dépenses</div><div class="value num">${money(by('expense'))}</div></div>
      <div class="card kpi"><div class="label">Solde de la période</div><div class="value num ${inn - out >= 0 ? 'pos' : 'neg'}">${money(inn - out, { sign: true })}</div></div></div>
      ${Object.keys(byMethod).length ? `<p class="muted" style="margin-top:-6px">Par moyen (net) : ${Object.entries(byMethod).map(([m, v]) => `<strong>${esc(m)}</strong> ${money(v, { sign: true })}`).join(' · ')}</p>` : ''}`;
    $('#pay-list', el).innerHTML = rows.length ? `<div class="table-wrap"><table><thead><tr><th>Date</th><th>Type</th><th>Tiers</th><th>Commande</th><th class="hide-sm">Détail</th><th>Moyen</th><th class="right">Montant</th><th class="right">Entrée / sortie</th><th></th></tr></thead><tbody>
      ${rows.map((p) => { const v = payLocal(p); const isIn = p.type === 'client'; return `<tr>
        <td class="nowrap">${fmtDate(p.date)}</td><td><span class="badge ${PAY_TYPES[p.type].badge}">${PAY_TYPES[p.type].short}</span></td>
        <td>${esc(p.type === 'supplier' ? supplierName(p.supplierId) : p.type === 'shipping' ? (get('shipments', p.shipmentId)?.forwarder || 'Livraison') : p.type === 'client' ? clientName(p.clientId) : '—')}</td>
        <td>${p.orderId ? `<a href="#/orders/${p.orderId}">${esc(get('orders', p.orderId)?.ref || '?')}</a>` : p.shipmentId ? `<a href="#/shipments/${p.shipmentId}">${esc(get('shipments', p.shipmentId)?.ref || '')}</a>` : '—'}</td>
        <td class="hide-sm"><small>${esc([p.kind, p.reference, p.note].filter(Boolean).join(' · '))}</small></td><td>${esc(p.method)}</td>
        <td class="right num">${p.currency === 'CNY' ? cny(p.amount) : p.currency === 'USD' ? '$ ' + esc(p.amount) : money(p.amount)}</td>
        <td class="right num ${isIn === v >= 0 ? 'pos' : 'neg'}">${(isIn ? 1 : -1) * v >= 0 ? '+' : '-'}${money(Math.abs(v))}</td>
        <td class="right nowrap">${p.type === 'client' ? `<button class="btn ghost sm" data-receipt="${p.id}" title="Reçu" aria-label="Reçu"><i class="i i-receipt"></i></button>` : ''}<button class="btn ghost sm" data-edit="${p.id}" title="Modifier" aria-label="Modifier"><i class="i i-pencil"></i></button><button class="btn ghost sm danger" data-del="${p.id}" title="Supprimer" aria-label="Supprimer"><i class="i i-x"></i></button></td></tr>`; }).join('')}
      </tbody></table></div>` : '<p class="empty">Aucun paiement sur la période.</p>';
    el._rows = rows;
  };

  const tb = $('.toolbar', el);
  const onF = (e) => { if (e.target.name in state) { state[e.target.name] = e.target.value; draw(); } };
  tb.addEventListener('input', debounce(onF, 150));
  tb.addEventListener('change', onF);
  el.addEventListener('click', async (e) => {
    const t = e.target.closest('button');
    if (!t) return;
    if (t.dataset.all !== undefined) { state.from = ''; state.to = ''; tb.querySelector('[name=from]').value = ''; tb.querySelector('[name=to]').value = ''; draw(); }
    if (t.dataset.new) openPaymentForm({ type: t.dataset.new, ...(t.dataset.new === 'supplier' ? { currency: 'CNY', method: 'Alipay' } : {}) });
    if (t.dataset.receipt) printReceipt(get('payments', t.dataset.receipt));
    if (t.dataset.edit) openPaymentForm(get('payments', t.dataset.edit));
    if (t.dataset.del && await confirmDialog('Supprimer ce paiement ?')) { remove('payments', t.dataset.del); toast('Paiement supprimé'); }
    if (t.dataset.export !== undefined) download(`paiements-${todayISO()}.csv`, toCSV(el._rows.map((p) => ({
      Date: p.date, Type: PAY_TYPES[p.type].label, Nature: p.kind || '', Client: clientName(p.clientId), Fournisseur: supplierName(p.supplierId),
      Commande: get('orders', p.orderId)?.ref || '', Moyen: p.method, Montant: p.amount, Devise: p.currency, Taux: p.rate || '', 'Montant local': Math.round(payLocal(p)), Reference: p.reference || '', Note: p.note || '',
    }))), 'text/csv;charset=utf-8');
  });
  draw();
}
