// Expéditions : lots / colis groupés chez le transitaire, répartition des frais.
import { esc, num, round, sum, fmtDate, todayISO, confirmDialog, toast } from '../utils.js';
import { db, get, upsert, remove, money, payLocal, statusBadge, clientName, orderCalc, SHIPMENT_STATUSES, shipModeLabel, statusOf } from '../store.js';
import { openShipmentForm, openPaymentForm } from '../forms.js';

const shipStatus = (id) => SHIPMENT_STATUSES.find((s) => s.id === id) || SHIPMENT_STATUSES[0];
const shipBadge = (id) => {
  const colors = { preparation: '', expedie: 'blue', en_transit: 'orange', arrive: 'purple', livre: 'green' };
  return `<span class="badge ${colors[id] || ''}">${esc(shipStatus(id).label)}</span>`;
};

export function render(el, route) {
  if (route.id) return renderDetail(el, route.id);
  const rows = [...db.shipments].sort((a, b) => (b.departDate || '').localeCompare(a.departDate || ''));
  const unassigned = db.orders.filter((o) => !o.shipmentId && ['confirmee', 'payee_fournisseur', 'expediee_chine'].includes(o.status));
  el.innerHTML = `
  <div class="page-head"><h1>Expéditions & transitaires</h1><div class="actions"><button class="btn primary" data-new><i class="i i-plus"></i>Nouveau lot</button></div></div>
  <p class="muted">Regroupez plusieurs commandes dans un même lot (colis, carton, conteneur) envoyé par votre transitaire, puis répartissez automatiquement le coût du transport entre les commandes au prorata du poids.</p>
  ${unassigned.length ? `<div class="alert info">${unassigned.length} commande(s) payée(s)/confirmée(s) ne sont dans aucun lot. <a href="#/orders?filter=noship">Voir</a></div>` : ''}
  <div class="card">${rows.length ? `<div class="table-wrap"><table><thead><tr><th>Lot</th><th>Transitaire</th><th>Mode</th><th>Statut</th><th>Départ</th><th>Arrivée prévue</th><th class="right">Commandes</th><th class="right">Poids</th><th class="right">Coût</th><th class="right">Payé</th></tr></thead><tbody>
    ${rows.map((s) => { const paid = sum(db.payments.filter((p) => p.shipmentId === s.id), payLocal); const late = s.etaDate && s.etaDate < todayISO() && !['arrive', 'livre'].includes(s.status); return `<tr class="clickable" data-id="${s.id}">
      <td><strong>${esc(s.ref)}</strong></td><td>${esc(s.forwarder)}</td><td>${esc(shipModeLabel(s.mode))}</td><td>${shipBadge(s.status)}</td><td>${fmtDate(s.departDate)}</td>
      <td class="${late ? 'neg' : ''}">${fmtDate(s.etaDate)}${late ? '<span class="late-dot" title="En retard"></span>' : ''}</td><td class="right">${(s.orderIds || []).length}</td><td class="right num">${num(s.weightKg) || '—'} kg</td>
      <td class="right num">${money(s.cost)}</td><td class="right num ${paid + 0.5 < num(s.cost) ? 'warn' : 'pos'}">${money(paid)}</td></tr>`; }).join('')}
  </tbody></table></div>` : '<p class="empty">Aucun lot d\'expédition pour le moment.</p>'}</div>`;
  el.querySelector('[data-new]').onclick = () => openShipmentForm(null, (s) => (location.hash = `#/shipments/${s.id}`));
  el.addEventListener('click', (e) => { const tr = e.target.closest('tr[data-id]'); if (tr) location.hash = `#/shipments/${tr.dataset.id}`; });
}

function renderDetail(el, id) {
  const s = get('shipments', id);
  if (!s) { el.innerHTML = '<div class="alert danger">Lot introuvable. <a href="#/shipments">Retour</a></div>'; return; }
  const orders = (s.orderIds || []).map((oid) => get('orders', oid)).filter(Boolean);
  const pays = db.payments.filter((p) => p.shipmentId === id);
  const paid = sum(pays, payLocal);
  const totalW = sum(orders, (o) => o.shipping?.weightKg);

  el.innerHTML = `
  <div class="page-head"><a class="btn ghost icon back" href="#/shipments" aria-label="Retour"><i class="i i-back"></i></a><h1>${esc(s.ref)}</h1>${shipBadge(s.status)}
    <div class="actions"><button class="btn" data-act="edit"><i class="i i-pencil"></i>Modifier</button><button class="btn danger" data-act="del" aria-label="Supprimer" title="Supprimer"><i class="i i-trash"></i></button>
    <button class="btn" data-act="pay"><i class="i i-plus"></i>Paiement transitaire</button></div></div>
  <div class="card" style="margin-bottom:16px"><div class="stepper">
    ${SHIPMENT_STATUSES.map((st, i) => { const cur = SHIPMENT_STATUSES.findIndex((x) => x.id === s.status); return `<div class="step ${i < cur ? 'done' : i === cur ? 'current' : ''}" data-status="${st.id}">${esc(st.label)}</div>`; }).join('')}
  </div><p class="hint">Cliquer sur une étape met à jour le lot <strong>et le statut de toutes ses commandes</strong>.</p></div>
  <div class="grid grid-3">
    <div class="card"><h3>Informations</h3><dl class="dl">
      <dt>Transitaire</dt><dd>${esc(s.forwarder)}</dd><dt>Mode</dt><dd>${esc(shipModeLabel(s.mode))}</dd>
      <dt>Suivi</dt><dd>${esc(s.tracking || '—')}</dd><dt>Départ</dt><dd>${fmtDate(s.departDate)}</dd><dt>Arrivée prévue</dt><dd>${fmtDate(s.etaDate)}</dd>
      <dt>Poids / volume</dt><dd>${num(s.weightKg) || '—'} kg · ${num(s.cbm) || '—'} m³</dd></dl>
      ${s.notes ? `<p style="white-space:pre-wrap">${esc(s.notes)}</p>` : ''}</div>
    <div class="card"><h3>Coûts</h3>
      <div class="summary-row"><span>Coût du lot</span><strong class="num">${money(s.cost)}</strong></div>
      <div class="summary-row"><span>Payé au transitaire</span><span class="num pos">${money(paid)}</span></div>
      <div class="summary-row"><span>Reste à payer</span><span class="num ${num(s.cost) - paid > 0.5 ? 'neg' : ''}">${money(Math.max(0, num(s.cost) - paid))}</span></div>
      <div class="summary-row"><span>Coût / kg</span><span class="num">${num(s.weightKg) ? money(num(s.cost) / num(s.weightKg)) : '—'}</span></div>
      <div class="summary-row"><span>Facturé aux clients</span><span class="num">${money(sum(orders, (o) => o.shipping?.charged))}</span></div>
      <button class="btn primary sm" data-act="split" style="width:100%;margin-top:10px"><i class="i i-scale"></i>Répartir le coût entre les commandes</button>
      <p class="hint">Au prorata du poids de chaque commande (ou à parts égales si aucun poids). Met à jour le « coût transport international » des commandes.</p></div>
    <div class="card"><h3>Paiements transitaire</h3>
      ${pays.length ? `<ul class="list">${pays.map((p) => `<li><span>${fmtDate(p.date)} · ${esc(p.method)}</span><strong class="num">${money(payLocal(p))}</strong></li>`).join('')}</ul>` : '<p class="empty">Aucun paiement.</p>'}</div>
  </div>
  <div class="card" style="margin-top:16px"><h3>Commandes du lot (${orders.length})</h3>
    ${orders.length ? `<div class="table-wrap"><table><thead><tr><th>Réf.</th><th>Client</th><th>Statut</th><th class="right">Poids</th><th class="right">Part</th><th class="right">Coût transport</th><th class="right">Facturé client</th><th class="right">Reste client</th></tr></thead><tbody>
    ${orders.map((o) => { const c = orderCalc(o); const w = num(o.shipping?.weightKg); return `<tr class="clickable" data-order="${o.id}"><td class="ref">${esc(o.ref)}</td><td>${esc(clientName(o.clientId))}</td><td>${statusBadge(o.status)}</td>
      <td class="right num">${w || '—'} kg</td><td class="right">${totalW ? round((w / totalW) * 100, 1) + ' %' : '—'}</td><td class="right num">${money(o.shipping?.intlCost)}</td><td class="right num">${money(o.shipping?.charged)}</td><td class="right num">${money(c.balance)}</td></tr>`; }).join('')}
    </tbody></table></div>` : '<p class="empty">Aucune commande dans ce lot. Cliquez sur « Modifier » pour en ajouter.</p>'}</div>`;

  el.addEventListener('click', async (e) => {
    const t = e.target.closest('[data-act],[data-status],[data-order]');
    if (!t) return;
    if (t.dataset.order) return (location.hash = `#/orders/${t.dataset.order}`);
    if (t.dataset.status) {
      const st = shipStatus(t.dataset.status);
      db.orders.forEach((o) => {
        if (!s.orderIds.includes(o.id) || o.status === 'annulee' || o.status === st.order) return;
        o.status = st.order;
        o.history = [...(o.history || []), { date: todayISO(), status: st.order, note: `Lot ${s.ref} : ${st.label}` }];
      });
      const patch = { id, status: st.id };
      if (st.id === 'arrive' && !s.arrivalDate) patch.arrivalDate = todayISO();
      upsert('shipments', patch);
      return toast(`Lot et ${orders.length} commande(s) → ${st.label} / ${statusOf(st.order).label}`, 'success');
    }
    const a = t.dataset.act;
    if (a === 'edit') openShipmentForm(s);
    if (a === 'pay') openPaymentForm({ type: 'shipping', shipmentId: id, amount: Math.max(0, num(s.cost) - paid) });
    if (a === 'split') {
      if (!orders.length || !num(s.cost)) return toast('Ajoutez des commandes et un coût au lot.', 'error');
      if (!(await confirmDialog(`Répartir ${money(s.cost)} entre ${orders.length} commande(s) ? Le coût transport international de chaque commande sera remplacé.`, { danger: false, okLabel: 'Répartir' }))) return;
      orders.forEach((o) => {
        const share = totalW ? num(o.shipping?.weightKg) / totalW : 1 / orders.length;
        o.shipping = { ...(o.shipping || {}), intlCost: Math.round(num(s.cost) * share) };
      });
      upsert('shipments', { id });
      toast('Coût réparti', 'success');
    }
    if (a === 'del' && await confirmDialog(`Supprimer le lot ${esc(s.ref)} ? (les commandes sont conservées)`)) { remove('shipments', id); location.hash = '#/shipments'; }
  });
}
