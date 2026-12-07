// Fournisseurs en Chine : achats, paiements, soldes en yuan.
import { $, esc, num, fmtDate, normalize, debounce, confirmDialog, toast } from '../utils.js';
import { db, get, remove, supplierStats, money, cny, payLocal, statusBadge, clientName, settings } from '../store.js';
import { openSupplierForm, openPaymentForm } from '../forms.js';

let q = '';

export function render(el, route) {
  if (route.id) return renderDetail(el, route.id);
  el.innerHTML = `
  <div class="page-head"><h1>Fournisseurs en Chine</h1><div class="actions">
    <button class="btn" data-pay><i class="i i-plus"></i>Paiement fournisseur</button><button class="btn primary" data-new><i class="i i-plus"></i>Nouveau fournisseur</button></div></div>
  <div class="card"><div class="toolbar"><input class="grow" type="search" placeholder="Rechercher (nom, plateforme, WeChat, ville)…" value="${esc(q)}" data-q></div><div id="sup-list"></div></div>`;
  const box = $('#sup-list', el);
  const draw = () => {
    const nq = normalize(q);
    const rows = db.suppliers.map((s) => ({ s, st: supplierStats(s.id) }))
      .filter(({ s }) => !nq || normalize(`${s.name} ${s.platform} ${s.wechat} ${s.city} ${s.contact}`).includes(nq))
      .sort((a, b) => b.st.purchasedCNY - a.st.purchasedCNY);
    box.innerHTML = rows.length ? `<div class="table-wrap"><table><thead><tr><th>Fournisseur</th><th>Plateforme</th><th class="hide-sm">WeChat</th><th class="hide-sm">Ville</th><th class="right">Commandes</th><th class="right">Acheté</th><th class="right">Payé</th><th class="right">Reste à payer</th></tr></thead><tbody>
      ${rows.map(({ s, st }) => `<tr class="clickable" data-id="${s.id}"><td><strong>${esc(s.name)}</strong> <span class="muted">${esc((s.rating || '').replace(/⭐/g, '★'))}</span></td><td><span class="badge purple">${esc(s.platform || '—')}</span></td>
        <td class="hide-sm">${esc(s.wechat || '—')}</td><td class="hide-sm">${esc(s.city || '—')}</td><td class="right">${st.orders}</td>
        <td class="right num">${cny(st.purchasedCNY)}</td><td class="right num">${cny(st.paidCNY)}</td><td class="right num ${st.dueCNY > 0.01 ? 'neg' : ''}"><strong>${cny(st.dueCNY)}</strong></td></tr>`).join('')}
      </tbody></table></div>` : '<p class="empty">Aucun fournisseur. Ajoutez vos boutiques 1688, Taobao, Alibaba…</p>';
  };
  el.querySelector('[data-q]').addEventListener('input', debounce((e) => { q = e.target.value; draw(); }, 150));
  el.querySelector('[data-new]').onclick = () => openSupplierForm({}, (s) => (location.hash = `#/suppliers/${s.id}`));
  el.querySelector('[data-pay]').onclick = () => openPaymentForm({ type: 'supplier', currency: 'CNY', method: 'Alipay' });
  box.addEventListener('click', (e) => { const tr = e.target.closest('tr[data-id]'); if (tr) location.hash = `#/suppliers/${tr.dataset.id}`; });
  draw();
}

function renderDetail(el, id) {
  const s = get('suppliers', id);
  if (!s) { el.innerHTML = '<div class="alert danger">Fournisseur introuvable. <a href="#/suppliers">Retour</a></div>'; return; }
  const st = supplierStats(id);
  const lines = [];
  for (const o of db.orders) for (const i of o.items || []) if (i.supplierId === id) lines.push({ o, i });
  lines.sort((a, b) => (b.o.date || '').localeCompare(a.o.date || ''));
  const pays = db.payments.filter((p) => p.type === 'supplier' && p.supplierId === id).sort((a, b) => (b.date || '').localeCompare(a.date || ''));

  el.innerHTML = `
  <div class="page-head"><a class="btn ghost icon back" href="#/suppliers" aria-label="Retour"><i class="i i-back"></i></a><h1>${esc(s.name)}</h1><span class="badge purple">${esc(s.platform || '')}</span>
    <div class="actions"><button class="btn" data-act="edit"><i class="i i-pencil"></i>Modifier</button><button class="btn danger" data-act="del" aria-label="Supprimer" title="Supprimer"><i class="i i-trash"></i></button><button class="btn primary" data-act="pay"><i class="i i-plus"></i>Paiement</button></div></div>
  <div class="kpis">
    <div class="card kpi"><div class="label">Commandes</div><div class="value">${st.orders}</div></div>
    <div class="card kpi"><div class="label">Total acheté</div><div class="value num">${cny(st.purchasedCNY)}</div><div class="sub">≈ ${money(st.purchasedCNY * settings().rateCNY)}</div></div>
    <div class="card kpi"><div class="label">Total payé</div><div class="value num">${cny(st.paidCNY)}</div><div class="sub">${money(st.paidLocal)} décaissés</div></div>
    <div class="card kpi"><div class="label">Reste à payer</div><div class="value num">${cny(st.dueCNY)}</div></div>
  </div>
  <div class="grid grid-3">
    <div class="card"><h3>Coordonnées</h3><dl class="dl">
      <dt>Contact</dt><dd>${esc(s.contact || '—')}</dd><dt>WeChat</dt><dd>${esc(s.wechat || '—')}</dd>
      <dt>Téléphone</dt><dd>${esc(s.phone || '—')}</dd><dt>Ville</dt><dd>${esc(s.city || '—')}</dd>
      <dt>Boutique</dt><dd>${s.url ? `<a href="${esc(s.url)}" target="_blank" rel="noopener">Ouvrir <i class="i i-link"></i></a>` : '—'}</dd>
      <dt>Paiement</dt><dd>${esc(s.payInfo || '—')}</dd><dt>Évaluation</dt><dd>${esc((s.rating || '—').replace(/⭐/g, '★'))}</dd></dl>
      ${s.notes ? `<p style="white-space:pre-wrap;margin-top:10px">${esc(s.notes)}</p>` : ''}</div>
    <div class="card" style="grid-column:span 2"><h3>Articles commandés</h3>
      ${lines.length ? `<div class="table-wrap"><table><thead><tr><th>Commande</th><th>Date</th><th>Client</th><th>Article</th><th class="right">Qté</th><th class="right">Total ¥</th><th>Statut</th></tr></thead><tbody>
      ${lines.map(({ o, i }) => `<tr class="clickable" data-order="${o.id}"><td>${esc(o.ref)}</td><td>${fmtDate(o.date)}</td><td>${esc(clientName(o.clientId))}</td><td>${esc(i.name)}</td><td class="right">${esc(i.qty)}</td><td class="right num">${cny(num(i.qty) * num(i.unitCNY))}</td><td>${statusBadge(o.status)}</td></tr>`).join('')}
      </tbody></table></div>` : '<p class="empty">Aucun article.</p>'}</div>
  </div>
  <div class="card" style="margin-top:16px"><h3>Paiements effectués</h3>
    ${pays.length ? `<div class="table-wrap"><table><thead><tr><th>Date</th><th>Commande</th><th>Moyen</th><th>Réf.</th><th class="right">Montant</th><th class="right">Taux</th><th class="right">Coût local</th></tr></thead><tbody>
    ${pays.map((p) => `<tr><td>${fmtDate(p.date)}</td><td>${p.orderId ? `<a href="#/orders/${p.orderId}">${esc(get('orders', p.orderId)?.ref || '')}</a>` : '—'}</td><td>${esc(p.method)}</td><td>${esc(p.reference || '')}</td>
      <td class="right num">${p.currency === 'CNY' ? cny(p.amount) : money(p.amount)}</td><td class="right">${esc(p.rate || '—')}</td><td class="right num">${money(payLocal(p))}</td></tr>`).join('')}
    </tbody></table></div>` : '<p class="empty">Aucun paiement.</p>'}</div>`;

  el.addEventListener('click', async (e) => {
    const t = e.target.closest('[data-act],[data-order]');
    if (!t) return;
    if (t.dataset.order) location.hash = `#/orders/${t.dataset.order}`;
    const a = t.dataset.act;
    if (a === 'edit') openSupplierForm(s);
    if (a === 'pay') openPaymentForm({ type: 'supplier', supplierId: id, currency: 'CNY', method: 'Alipay' });
    if (a === 'del') {
      if (lines.length || pays.length) return toast('Ce fournisseur est utilisé dans des commandes ou paiements.', 'error');
      if (await confirmDialog(`Supprimer ${esc(s.name)} ?`)) { remove('suppliers', id); location.hash = '#/suppliers'; }
    }
  });
}
