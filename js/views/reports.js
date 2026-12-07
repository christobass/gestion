// Rapports : rentabilité par période, client, fournisseur, article ; exports.
import { $, esc, num, sum, todayISO, monthKey, monthLabel, download, toCSV } from '../utils.js';
import { db, orderCalc, money, cny, payLocal, clientName, supplierName, STATUSES, settings } from '../store.js';
import { barChart, hBars } from '../charts.js';

const state = { from: '', to: '', preset: 'year' };

function presetRange(p) {
  const d = new Date(), y = d.getFullYear(), m = d.getMonth();
  const iso = (dt) => { dt.setMinutes(dt.getMinutes() - dt.getTimezoneOffset()); return dt.toISOString().slice(0, 10); };
  if (p === 'month') return [iso(new Date(y, m, 1)), todayISO()];
  if (p === 'lastmonth') return [iso(new Date(y, m - 1, 1)), iso(new Date(y, m, 0))];
  if (p === 'quarter') return [iso(new Date(y, m - 2, 1)), todayISO()];
  if (p === 'year') return [`${y}-01-01`, todayISO()];
  if (p === 'lastyear') return [`${y - 1}-01-01`, `${y - 1}-12-31`];
  return ['', ''];
}

export function render(el) {
  if (state.preset !== 'custom') [state.from, state.to] = presetRange(state.preset);
  const inRange = (d) => (!state.from || d >= state.from) && (!state.to || d <= state.to);
  const rows = db.orders.filter((o) => inRange(o.date || '') && o.status !== 'devis').map((o) => ({ o, c: orderCalc(o) }));
  const live = rows.filter((r) => !r.c.cancelled);
  const pays = db.payments.filter((p) => inRange(p.date || ''));
  const T = {
    orders: live.length, cancelled: rows.length - live.length,
    ca: sum(live, (r) => r.c.total), goods: sum(live, (r) => r.c.goodsCost), goodsCNY: sum(live, (r) => r.c.cny),
    ship: sum(live, (r) => r.c.shipCost), shipCharged: sum(live, (r) => r.o.shipping?.charged), fees: sum(live, (r) => r.o.serviceFee),
    other: sum(live, (r) => r.c.extraCost + r.c.expensesPaid), profit: sum(rows, (r) => r.c.profit),
  };
  const generalExpenses = sum(pays.filter((p) => p.type === 'expense' && !p.orderId), payLocal);
  const net = T.profit - generalExpenses;

  // par mois
  const months = [...new Set(live.map((r) => monthKey(r.o.date)))].sort();
  const monthly = months.map((m) => { const rs = live.filter((r) => monthKey(r.o.date) === m); return { m, ca: sum(rs, (r) => r.c.total), profit: sum(rs, (r) => r.c.profit), n: rs.length }; });

  // par client
  const byClient = {};
  live.forEach((r) => { const k = r.o.clientId; byClient[k] ??= { ca: 0, profit: 0, n: 0 }; byClient[k].ca += r.c.total; byClient[k].profit += r.c.profit; byClient[k].n++; });
  // par fournisseur & article
  const bySup = {}, byItem = {};
  live.forEach(({ o }) => (o.items || []).forEach((i) => {
    const v = num(i.qty) * num(i.unitCNY);
    bySup[i.supplierId || ''] = (bySup[i.supplierId || ''] || 0) + v;
    const k = (i.name || '').trim().toLowerCase();
    byItem[k] ??= { name: i.name, qty: 0, sale: 0, margin: 0 };
    byItem[k].qty += num(i.qty);
    byItem[k].sale += num(i.qty) * num(i.unitSale);
    byItem[k].margin += num(i.qty) * (num(i.unitSale) - num(i.unitCNY) * (num(o.rateCNY) || settings().rateCNY));
  }));
  const methods = {};
  pays.filter((p) => p.type === 'client').forEach((p) => { methods[p.method] = (methods[p.method] || 0) + payLocal(p); });

  el.innerHTML = `
  <div class="page-head"><h1>Rapports</h1><div class="actions">
    <button class="btn" data-exp="orders"><i class="i i-download"></i>Commandes CSV</button><button class="btn" data-exp="items"><i class="i i-download"></i>Articles CSV</button><button class="btn" data-print><i class="i i-printer"></i>Imprimer</button></div></div>
  <div class="card" style="margin-bottom:16px"><div class="toolbar" style="margin:0">
    ${[['month', 'Ce mois'], ['lastmonth', 'Mois dernier'], ['quarter', '3 derniers mois'], ['year', 'Cette année'], ['lastyear', 'Année dernière'], ['all', 'Tout']].map(([k, l]) => `<button class="btn sm ${state.preset === k ? 'primary' : ''}" data-preset="${k}">${l}</button>`).join('')}
    <span class="grow"></span><input type="date" name="from" value="${state.from}" style="width:auto"> → <input type="date" name="to" value="${state.to}" style="width:auto"></div></div>

  <div class="kpis">
    <div class="card kpi"><div class="label">Commandes</div><div class="value">${T.orders}</div><div class="sub">${T.cancelled} annulée(s)</div></div>
    <div class="card kpi"><div class="label">Chiffre d'affaires</div><div class="value num">${money(T.ca)}</div></div>
    <div class="card kpi"><div class="label">Coût marchandises</div><div class="value num">${money(T.goods)}</div><div class="sub">${cny(T.goodsCNY)}</div></div>
    <div class="card kpi"><div class="label">Coût livraison</div><div class="value num">${money(T.ship)}</div><div class="sub">Facturé : ${money(T.shipCharged)} (${T.shipCharged - T.ship >= 0 ? '+' : ''}${money(T.shipCharged - T.ship)})</div></div>
    <div class="card kpi"><div class="label">Bénéfice brut</div><div class="value num">${money(T.profit)}</div><div class="sub">Marge ${T.ca ? ((T.profit / T.ca) * 100).toFixed(1) : 0} %</div></div>
    <div class="card kpi"><div class="label">Bénéfice net</div><div class="value num ${net >= 0 ? 'pos' : 'neg'}">${money(net)}</div><div class="sub">après ${money(generalExpenses)} de charges générales</div></div>
    <div class="card kpi"><div class="label">Panier moyen</div><div class="value num">${money(T.orders ? T.ca / T.orders : 0)}</div></div>
  </div>

  <div class="card" style="margin-bottom:16px"><h3>Évolution mensuelle</h3>
    ${monthly.length ? barChart(monthly.map((x) => ({ label: monthLabel(x.m), values: [x.ca, x.profit] })), [{ name: "Chiffre d'affaires", color: 'var(--bar-1)', hi: 'var(--bar-hi-1)' }, { name: 'Bénéfice', color: 'var(--bar-2)', hi: 'var(--bar-hi-2)' }], { format: money, hiLabel: 'Dernier mois' }) : '<p class="empty">Aucune donnée</p>'}
    ${monthly.length ? `<div class="table-wrap" style="margin-top:12px"><table><thead><tr><th>Mois</th><th class="right">Commandes</th><th class="right">CA</th><th class="right">Bénéfice</th><th class="right">Marge</th></tr></thead><tbody>
      ${monthly.map((x) => `<tr><td>${monthLabel(x.m)}</td><td class="right">${x.n}</td><td class="right num">${money(x.ca)}</td><td class="right num">${money(x.profit)}</td><td class="right">${x.ca ? ((x.profit / x.ca) * 100).toFixed(1) : 0} %</td></tr>`).join('')}</tbody></table></div>` : ''}</div>

  <div class="grid grid-3">
    <div class="card"><h3>Meilleurs clients (CA)</h3>${hBars(Object.entries(byClient).sort((a, b) => b[1].ca - a[1].ca).slice(0, 10).map(([k, v]) => ({ label: `${clientName(k)} (${v.n})`, value: v.ca })), { format: money })}</div>
    <div class="card"><h3>Achats par fournisseur</h3>${hBars(Object.entries(bySup).sort((a, b) => b[1] - a[1]).slice(0, 10).map(([k, v]) => ({ label: k ? supplierName(k) : 'Non renseigné', value: v })), { format: cny })}</div>
    <div class="card"><h3>Encaissements par moyen</h3>${hBars(Object.entries(methods).sort((a, b) => b[1] - a[1]).map(([k, v]) => ({ label: k, value: v })), { format: money })}</div>
  </div>

  <div class="grid grid-2" style="margin-top:16px">
    <div class="card"><h3>Articles les plus vendus</h3>
      ${Object.keys(byItem).length ? `<div class="table-wrap"><table><thead><tr><th>Article</th><th class="right">Qté</th><th class="right">Ventes</th><th class="right">Marge brute</th></tr></thead><tbody>
      ${Object.values(byItem).sort((a, b) => b.sale - a.sale).slice(0, 15).map((i) => `<tr><td>${esc(i.name)}</td><td class="right">${i.qty}</td><td class="right num">${money(i.sale)}</td><td class="right num">${money(i.margin)}</td></tr>`).join('')}</tbody></table></div>` : '<p class="empty">Aucune donnée</p>'}</div>
    <div class="card"><h3>Répartition par statut</h3><ul class="list">
      ${STATUSES.map((s) => { const rs = rows.filter((r) => r.o.status === s.id); return rs.length ? `<li><span style="color:${s.color}">● ${esc(s.label)}</span><span>${rs.length} · ${money(sum(rs, (r) => r.c.total))}</span></li>` : ''; }).join('') || '<li class="muted">Aucune donnée</li>'}</ul>
      <h3 style="margin-top:16px">Dépenses générales</h3><ul class="list">
      ${pays.filter((p) => p.type === 'expense' && !p.orderId).map((p) => `<li><span>${esc(p.note || p.method)}</span><span class="num neg">${money(payLocal(p))}</span></li>`).join('') || '<li class="muted">Aucune</li>'}</ul></div>
  </div>`;

  el.onclick = (e) => {
    const b = e.target.closest('button');
    if (!b) return;
    if (b.dataset.preset) { state.preset = b.dataset.preset; render(el); }
    if (b.dataset.print !== undefined) {
      $('#print-root').innerHTML = `<div class="doc"><h1>Rapport ${esc(settings().businessName)}</h1><p>Période : ${esc(state.from || 'début')} → ${esc(state.to || "aujourd'hui")}</p>${$('.kpis', el).outerHTML}</div>`;
      setTimeout(() => window.print(), 50);
    }
    if (b.dataset.exp === 'orders') download(`rapport-commandes-${todayISO()}.csv`, toCSV(rows.map(({ o, c }) => ({ Reference: o.ref, Date: o.date, Client: clientName(o.clientId), CA: c.total, 'Cout marchandises': Math.round(c.goodsCost), 'Cout livraison': c.shipCost, Benefice: Math.round(c.profit), 'Marge %': c.margin.toFixed(1) }))), 'text/csv;charset=utf-8');
    if (b.dataset.exp === 'items') download(`rapport-articles-${todayISO()}.csv`, toCSV(Object.values(byItem).map((i) => ({ Article: i.name, Quantite: i.qty, Ventes: i.sale, 'Marge brute': Math.round(i.margin) }))), 'text/csv;charset=utf-8');
  };
  el.onchange = (e) => {
    if (e.target.name === 'from' || e.target.name === 'to') { state[e.target.name] = e.target.value; state.preset = 'custom'; render(el); }
  };
}
