// Tableau de bord : indicateurs clés, graphiques, alertes.
import { esc, sum, fmtDate, todayISO, monthKey, monthLabel, daysBetween } from '../utils.js';
import { db, orderCalc, money, cny, statusBadge, payBadge, clientName, payLocal, STATUSES, ACTIVE_STATUSES, PAY_TYPES, settings } from '../store.js';
import { barChart, hBars } from '../charts.js';
import { openOrderForm, openPaymentForm } from '../forms.js';

export function render(el) {
  const s = settings();
  if (!db.orders.length && !db.clients.length) {
    el.innerHTML = `<div class="card" style="text-align:center;padding:40px">
      <h1>Votre registre de commandes est vide</h1>
      <p class="muted">Commandes Chine → clients, avances, paiements fournisseurs en yuans, frais de livraison et bénéfices</p>
      <div class="toolbar" style="justify-content:center;margin-top:16px">
        <button class="btn primary" data-new-order><i class="i i-plus"></i>Créer ma première commande</button>
        <a class="btn" href="#/settings">Configurer devise et taux</a>
        <a class="btn" href="#/settings?demo=1">Charger des données de démo</a>
      </div></div>`;
    el.querySelector('[data-new-order]').onclick = () => openOrderForm();
    return;
  }

  const rows = db.orders.map((o) => ({ o, c: orderCalc(o) }));
  const live = rows.filter((r) => !r.c.cancelled);
  const month = monthKey(todayISO());
  const thisMonth = live.filter((r) => monthKey(r.o.date) === month);
  const active = live.filter((r) => ACTIVE_STATUSES.includes(r.o.status));
  const receivable = sum(live, (r) => Math.max(0, r.c.balance));
  const supplierDueCNY = sum(live.filter((r) => r.o.status !== 'devis'), (r) => Math.max(0, r.c.supplierCNYDue));
  const shipDue = sum(live, (r) => r.c.shippingDue);
  const advances = sum(active, (r) => r.c.clientPaid);
  const now = new Date();
  const prevDate = new Date(now.getFullYear(), now.getMonth() - 1, 1);
  const prevMonth = `${prevDate.getFullYear()}-${String(prevDate.getMonth() + 1).padStart(2, '0')}`;
  const prevName = prevDate.toLocaleDateString('fr-FR', { month: 'long' });
  const billed = (m) => live.filter((r) => monthKey(r.o.date) === m && r.o.status !== 'devis');
  const caNow = sum(billed(month), (r) => r.c.total), caPrev = sum(billed(prevMonth), (r) => r.c.total);
  const prNow = sum(billed(month), (r) => r.c.profit), prPrev = sum(billed(prevMonth), (r) => r.c.profit);
  const vs = (cur, prev) => {
    if (!prev) return `${money(prev)} en ${prevName}`;
    const pct = Math.round(((cur - prev) / Math.abs(prev)) * 100);
    return `${pct > 0 ? '+' : ''}${pct} % vs ${prevName}`;
  };
  const plural = (n, one, many) => `${n} ${n > 1 ? many : one}`;
  const monthPays = db.payments.filter((p) => monthKey(p.date) === month);
  const cashIn = sum(monthPays.filter((p) => p.type === 'client'), payLocal);
  const cashOut = sum(monthPays.filter((p) => p.type !== 'client'), payLocal);

  // 12 derniers mois
  const months = [];
  const d = new Date();
  for (let i = 11; i >= 0; i--) {
    const m = new Date(d.getFullYear(), d.getMonth() - i, 1);
    months.push(`${m.getFullYear()}-${String(m.getMonth() + 1).padStart(2, '0')}`);
  }
  const monthly = months.map((m) => {
    const rs = live.filter((r) => monthKey(r.o.date) === m && r.o.status !== 'devis');
    return { label: monthLabel(m), values: [sum(rs, (r) => r.c.total), sum(rs, (r) => r.c.profit)] };
  });

  const overdue = live.filter((r) => r.c.overdue).sort((a, b) => a.o.expectedDate.localeCompare(b.o.expectedDate));
  const debtors = live.filter((r) => r.c.balance > 0.5 && ['arrivee', 'livree'].includes(r.o.status));
  const toPaySupplier = live.filter((r) => r.c.supplierCNYDue > 0.01 && ['confirmee'].includes(r.o.status) && r.c.clientPaid > 0);
  const refunds = rows.filter((r) => r.c.payStatus === 'a_rembourser');
  const recent = [...db.orders].sort((a, b) => (b.createdAt || '').localeCompare(a.createdAt || '')).slice(0, 6);
  const lastPays = [...db.payments].sort((a, b) => (b.date + b.createdAt).localeCompare(a.date + a.createdAt)).slice(0, 6);

  el.innerHTML = `
  <div class="page-head"><h1>${(() => { const t = now.toLocaleDateString('fr-FR', { month: 'long', year: 'numeric' }); return t.charAt(0).toUpperCase() + t.slice(1); })()}</h1><span class="meta">${now.toLocaleDateString('fr-FR', { weekday: 'long', day: 'numeric' })}</span>
    <div class="actions"><button class="btn" data-pay><i class="i i-plus"></i>Paiement</button><button class="btn primary" data-new-order><i class="i i-plus"></i>Nouvelle commande</button></div></div>

  ${overdue.length ? `<div class="alert danger">${overdue.length} commande(s) en retard sur la date de livraison prévue <a href="#/orders?filter=overdue">Voir</a></div>` : ''}
  ${refunds.length ? `<div class="alert warn">${refunds.length} commande(s) annulée(s) avec un remboursement client à faire <a href="#/orders?status=annulee">Voir</a></div>` : ''}

  <div class="kpis">
    <div class="card kpi"><div class="label">Chiffre d'affaires du mois</div><div class="value">${money(caNow)}</div><div class="sub">${vs(caNow, caPrev)}</div></div>
    <div class="card kpi"><div class="label">Bénéfice estimé du mois</div><div class="value">${money(prNow)}</div><div class="sub">${vs(prNow, prPrev)}</div></div>
    <div class="card kpi"><div class="label">Caisse du mois</div><div class="value ${cashIn - cashOut >= 0 ? '' : 'neg'}">${money(cashIn - cashOut, { sign: true })}</div><div class="sub">${money(cashIn)} reçus, ${money(cashOut)} payés</div></div>
    <div class="card kpi"><div class="label">Commandes en cours</div><div class="value">${active.length}</div><div class="sub">${plural(thisMonth.length, 'nouvelle', 'nouvelles')} ce mois</div></div>
    <div class="card kpi"><div class="label">Avances détenues</div><div class="value">${money(advances)}</div><div class="sub">sur les commandes en cours</div></div>
    <div class="card kpi"><div class="label">Reste à encaisser</div><div class="value">${money(receivable)}</div><div class="sub">auprès de ${plural(live.filter((r) => r.c.balance > 0.5).length, 'commande', 'commandes')}</div></div>
    <div class="card kpi"><div class="label">Reste à payer aux fournisseurs</div><div class="value">${cny(supplierDueCNY)}</div><div class="sub">≈ ${money(supplierDueCNY * s.rateCNY)} au taux du jour</div></div>
    <div class="card kpi"><div class="label">Frais de livraison à régler</div><div class="value">${money(shipDue)}</div><div class="sub">transitaires et livreurs</div></div>
  </div>

  <div class="grid grid-3" style="margin-bottom:16px">
    <div class="card" style="grid-column:span 2"><div class="card-head"><h3>Chiffre d'affaires et bénéfice</h3><span class="muted">12 derniers mois</span></div>
      ${barChart(monthly, [{ name: "Chiffre d'affaires", color: 'var(--bar-1)', hi: 'var(--bar-hi-1)' }, { name: 'Bénéfice', color: 'var(--bar-2)', hi: 'var(--bar-hi-2)' }], { format: money, height: 260, hiLabel: 'Mois en cours' })}</div>
    <div class="card"><div class="card-head"><h3>Commandes par statut</h3></div>
      ${hBars(STATUSES.map((st) => ({ label: st.label, color: st.color, value: rows.filter((r) => r.o.status === st.id).length })), { format: (v) => String(v), lead: false })}</div>
  </div>

  <div class="grid grid-3">
    <div class="card"><div class="card-head"><h3>En retard</h3><a href="#/orders?filter=overdue">Tout voir</a></div>
      ${list(overdue.slice(0, 6), (r) => `<span><a href="#/orders/${r.o.id}">${esc(r.o.ref)}</a> · ${esc(clientName(r.o.clientId))}<br><small>Prévu le ${fmtDate(r.o.expectedDate)} (${daysBetween(r.o.expectedDate, todayISO())} j de retard)</small></span>${statusBadge(r.o.status)}`, 'Aucun retard')}</div>
    <div class="card"><div class="card-head"><h3>Soldes à réclamer</h3><a href="#/orders?filter=balance">Tout voir</a></div>
      ${list(debtors.slice(0, 6), (r) => `<span><a href="#/orders/${r.o.id}">${esc(r.o.ref)}</a> · ${esc(clientName(r.o.clientId))}<br><small>${esc(STATUSES.find((x) => x.id === r.o.status).label)}</small></span><strong class="num warn">${money(r.c.balance)}</strong>`, 'Aucun solde en attente sur les colis arrivés')}</div>
    <div class="card"><div class="card-head"><h3>À commander / payer en Chine</h3></div>
      ${list(toPaySupplier.slice(0, 6), (r) => `<span><a href="#/orders/${r.o.id}">${esc(r.o.ref)}</a> · ${esc(clientName(r.o.clientId))}<br><small>Avance reçue : ${money(r.c.clientPaid)}</small></span><strong class="num">${cny(r.c.supplierCNYDue)}</strong>`, 'Rien en attente')}</div>
  </div>

  <div class="grid grid-2" style="margin-top:16px">
    <div class="card"><div class="card-head"><h3>Dernières commandes</h3><a href="#/orders">Toutes</a></div>
      ${list(recent, (o) => { const c = orderCalc(o); return `<span><a href="#/orders/${o.id}">${esc(o.ref)}</a> · ${esc(clientName(o.clientId))}<br><small>${fmtDate(o.date)} · ${money(c.total)}</small></span><span>${statusBadge(o.status)} ${payBadge(c)}</span>`; }, 'Aucune commande')}</div>
    <div class="card"><div class="card-head"><h3>Derniers mouvements</h3><a href="#/payments">Journal</a></div>
      ${list(lastPays, (p) => `<span><span class="badge ${PAY_TYPES[p.type].badge}">${PAY_TYPES[p.type].short}</span> ${esc(p.kind || p.note || '')}<br><small>${fmtDate(p.date)} · ${esc(p.method)}</small></span><strong class="num ${p.type === 'client' ? 'pos' : 'neg'}">${p.type === 'client' ? '+' : '-'}${money(Math.abs(payLocal(p)))}</strong>`, 'Aucun paiement')}</div>
  </div>`;

  el.querySelector('[data-new-order]').onclick = () => openOrderForm();
  el.querySelector('[data-pay]').onclick = () => openPaymentForm();
}

function list(items, fn, emptyMsg) {
  if (!items.length) return `<p class="empty">${emptyMsg}</p>`;
  return `<ul class="list">${items.map((x) => `<li>${fn(x)}</li>`).join('')}</ul>`;
}
