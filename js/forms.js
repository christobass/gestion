// Formulaires partagés (modales) : client, fournisseur, paiement, commande, expédition.
import { $, $$, esc, uid, num, round, todayISO, formData, options, openModal, toast } from './utils.js';
import {
  db, settings, get, upsert, nextRef, money, cny, orderCalc, itemsTotals,
  STATUSES, PAY_TYPES, PAY_METHODS, CLIENT_PAY_KINDS, PLATFORMS, SHIP_MODES, SHIPMENT_STATUSES, clientName,
} from './store.js';

const field = (label, input, cls = '') => `<div class="field ${cls}"><label>${label}</label>${input}</div>`;
const inp = (name, value = '', attrs = '') => `<input name="${name}" value="${esc(value)}" ${attrs}>`;
const numInp = (name, value = '', attrs = '') => `<input type="number" step="any" name="${name}" value="${esc(value)}" ${attrs}>`;
const sorted = (col) => [...db[col]].sort((a, b) => a.name.localeCompare(b.name, 'fr'));

/* ---------------- Client ---------------- */
export function openClientForm(client = {}, onSaved) {
  openModal({
    title: client.id ? 'Modifier le client' : 'Nouveau client',
    body: `<form id="f-client" class="form-grid">
      ${field('Nom complet *', inp('name', client.name, 'required'), 'span-2')}
      ${field('Téléphone / WhatsApp', inp('phone', client.phone, 'type="tel" placeholder="+221 77 000 00 00"'))}
      ${field('E-mail', inp('email', client.email, 'type="email"'))}
      ${field('Ville', inp('city', client.city))}
      ${field('Adresse de livraison', inp('address', client.address), 'span-2')}
      ${field('Notes', `<textarea name="notes">${esc(client.notes)}</textarea>`, 'span-all')}
    </form>`,
    footer: `<button class="btn" data-close>Annuler</button><button class="btn primary" form="f-client">Enregistrer</button>`,
    onMount: (m, close) => $('#f-client', m).addEventListener('submit', (e) => {
      e.preventDefault();
      const saved = upsert('clients', { ...client, ...formData(e.target) });
      toast('Client enregistré', 'success');
      close();
      onSaved?.(saved);
    }),
  });
}

/* ---------------- Fournisseur ---------------- */
export function openSupplierForm(sup = {}, onSaved) {
  openModal({
    title: sup.id ? 'Modifier le fournisseur' : 'Nouveau fournisseur',
    body: `<form id="f-sup" class="form-grid">
      ${field('Nom de la boutique / société *', inp('name', sup.name, 'required'), 'span-2')}
      ${field('Plateforme', `<select name="platform">${options(PLATFORMS, sup.platform || '1688')}</select>`)}
      ${field('Contact (nom)', inp('contact', sup.contact))}
      ${field('WeChat', inp('wechat', sup.wechat))}
      ${field('Téléphone', inp('phone', sup.phone, 'type="tel"'))}
      ${field('Ville', inp('city', sup.city, 'placeholder="Guangzhou, Yiwu…"'))}
      ${field('Lien boutique', inp('url', sup.url, 'type="url" placeholder="https://"'), 'span-2')}
      ${field('Compte Alipay / bancaire', inp('payInfo', sup.payInfo), 'span-2')}
      ${field('Évaluation', `<select name="rating">${options(['', '★', '★★', '★★★', '★★★★', '★★★★★'], sup.rating)}</select>`)}
      ${field('Notes (qualité, délais, MOQ…)', `<textarea name="notes">${esc(sup.notes)}</textarea>`, 'span-all')}
    </form>`,
    footer: `<button class="btn" data-close>Annuler</button><button class="btn primary" form="f-sup">Enregistrer</button>`,
    onMount: (m, close) => $('#f-sup', m).addEventListener('submit', (e) => {
      e.preventDefault();
      const saved = upsert('suppliers', { ...sup, ...formData(e.target) });
      toast('Fournisseur enregistré', 'success');
      close();
      onSaved?.(saved);
    }),
  });
}

/* ---------------- Paiement ---------------- */
export function openPaymentForm(preset = {}, onSaved) {
  const s = settings();
  const p = { type: 'client', currency: 'LOCAL', date: todayISO(), method: PAY_METHODS[0], ...preset };
  const order = p.orderId ? get('orders', p.orderId) : null;
  if (!p.id && order) {
    const c = orderCalc(order);
    if (p.type === 'client' && p.amount === undefined) {
      p.amount = Math.max(0, round(c.balance, s.decimals));
      p.kind = c.clientPaid > 0 ? 'Solde' : 'Avance';
    }
    if (p.type === 'supplier' && p.amount === undefined) {
      p.currency = 'CNY';
      p.amount = Math.max(0, round(c.supplierCNYDue, 2));
      p.supplierId ||= order.items?.find((i) => i.supplierId)?.supplierId || '';
      p.method = 'Alipay';
    }
    if (p.type === 'shipping' && p.amount === undefined) p.amount = Math.max(0, round(c.shippingDue, s.decimals));
  }
  if (p.type === 'supplier' && !p.id && !preset.currency) p.currency = 'CNY';
  const ordersOpts = [...db.orders].sort((a, b) => (b.date || '').localeCompare(a.date || ''))
    .map((o) => ({ id: o.id, label: `${o.ref} — ${clientName(o.clientId)}` }));

  openModal({
    title: p.id ? 'Modifier le paiement' : 'Enregistrer un paiement',
    body: `<form id="f-pay" class="form-grid">
      ${field('Type *', `<select name="type">${options(Object.entries(PAY_TYPES).map(([id, t]) => ({ id, label: t.label })), p.type)}</select>`, 'span-2')}
      ${field('Date *', inp('date', p.date, 'type="date" required'))}
      ${field('Nature', `<select name="kind">${options(CLIENT_PAY_KINDS, p.kind, { empty: '—' })}</select>`, 'pf-client')}
      ${field('Montant *', numInp('amount', p.amount ?? '', 'required min="0"'))}
      ${field('Devise', `<select name="currency">${options([{ id: 'LOCAL', label: `${s.currency} (${s.currencySymbol})` }, { id: 'CNY', label: 'CNY (¥ yuan)' }, { id: 'USD', label: 'USD ($)' }], p.currency)}</select>`)}
      ${field('Taux de change', numInp('rate', p.rate || '', 'placeholder="1 unité = ? ' + esc(s.currencySymbol) + '"') + '<div class="hint" id="pay-conv"></div>', 'pf-rate')}
      ${field('Moyen de paiement', `<select name="method">${options(PAY_METHODS, p.method)}</select>`)}
      ${field('Commande liée', `<select name="orderId">${options(ordersOpts, p.orderId, { empty: '— Aucune —' })}</select>`, 'span-2')}
      ${field('Fournisseur', `<select name="supplierId">${options(sorted('suppliers'), p.supplierId, { empty: '—' })}</select>`, 'pf-supplier')}
      ${field('Lot d\'expédition', `<select name="shipmentId">${options(db.shipments.map((x) => ({ id: x.id, label: `${x.ref} — ${x.forwarder || ''}` })), p.shipmentId, { empty: '—' })}</select>`, 'pf-shipping')}
      ${field('Référence (n° transaction)', inp('reference', p.reference))}
      ${field('Note', inp('note', p.note), 'span-all')}
    </form>`,
    footer: `<button class="btn" data-close>Annuler</button><button class="btn primary" form="f-pay">Enregistrer</button>`,
    onMount: (m, close) => {
      const f = $('#f-pay', m);
      const sync = () => {
        const type = f.type.value, cur = f.currency.value;
        $$('.pf-client', m).forEach((e) => e.classList.toggle('hidden', type !== 'client'));
        $$('.pf-supplier', m).forEach((e) => e.classList.toggle('hidden', type !== 'supplier'));
        $$('.pf-shipping', m).forEach((e) => e.classList.toggle('hidden', type !== 'shipping'));
        $$('.pf-rate', m).forEach((e) => e.classList.toggle('hidden', cur === 'LOCAL'));
        if (cur !== 'LOCAL' && !num(f.rate.value)) f.rate.value = cur === 'CNY' ? s.rateCNY : s.rateUSD;
        $('#pay-conv', m).textContent = cur !== 'LOCAL' ? `≈ ${money(num(f.amount.value) * num(f.rate.value))}` : '';
      };
      f.addEventListener('input', sync);
      f.addEventListener('change', sync);
      sync();
      f.addEventListener('submit', (e) => {
        e.preventDefault();
        const d = formData(f);
        if (d.currency === 'LOCAL') d.rate = '';
        if (d.type !== 'client') d.kind = d.kind === 'Remboursement' ? d.kind : '';
        const o = d.orderId ? get('orders', d.orderId) : null;
        d.clientId = o?.clientId || p.clientId || '';
        const saved = upsert('payments', { ...p, ...d });
        toast('Paiement enregistré', 'success');
        close();
        onSaved?.(saved);
      });
    },
  });
}

/* ---------------- Commande ---------------- */
export function openOrderForm(existing, { onSaved, clientId } = {}) {
  const s = settings();
  const isNew = !existing;
  const o = existing ? structuredClone(existing) : {
    clientId: clientId || '', date: todayISO(), expectedDate: todayISO(num(s.defaultLeadDays)), status: 'confirmee',
    rateCNY: s.rateCNY, items: [], shipping: { mode: 'air', weightKg: '', cbm: '', intlCost: '', localCost: '', charged: '' },
    serviceFee: '', discount: '', extraCost: '', domesticChinaCNY: '', tracking: '', notes: '', history: [],
  };
  o.shipping ||= {};
  if (!o.items.length) o.items.push(newItem());
  let items = o.items;

  const itemRow = (it, i) => `<tr data-i="${i}">
    <td style="min-width:200px"><input data-k="name" value="${esc(it.name)}" placeholder="Désignation *">
      <input data-k="link" value="${esc(it.link)}" placeholder="Lien produit (1688, Taobao…)" style="margin-top:4px;font-size:.8rem">
      <input data-k="variant" value="${esc(it.variant)}" placeholder="Couleur / taille / variante" style="margin-top:4px;font-size:.8rem"></td>
    <td style="min-width:140px"><select data-k="supplierId">${options(sorted('suppliers'), it.supplierId, { empty: '—' })}</select></td>
    <td><input data-k="qty" type="number" step="any" min="0" value="${esc(it.qty)}" style="width:70px"></td>
    <td><input data-k="unitCNY" type="number" step="any" min="0" value="${esc(it.unitCNY)}" style="width:90px"></td>
    <td><input data-k="weightKg" type="number" step="any" min="0" value="${esc(it.weightKg)}" style="width:80px"></td>
    <td><input data-k="unitSale" type="number" step="any" min="0" value="${esc(it.unitSale)}" style="width:110px"></td>
    <td class="num right" data-line></td>
    <td><button type="button" class="btn ghost icon danger" data-del-item title="Supprimer" aria-label="Supprimer"><i class="i i-x"></i></button></td>
  </tr>`;

  const body = `<form id="f-order">
    <fieldset><legend>Client & suivi</legend><div class="form-grid">
      ${field('Client *', `<div style="display:flex;gap:6px"><select name="clientId" required>${options(sorted('clients'), o.clientId, { empty: '— Choisir —' })}</select><button type="button" class="btn" data-new-client title="Nouveau client" aria-label="Nouveau client"><i class="i i-plus"></i></button></div>`, 'span-2')}
      ${field('Date de commande', inp('date', o.date, 'type="date"'))}
      ${field('Livraison prévue', inp('expectedDate', o.expectedDate, 'type="date"'))}
      ${field('Statut', `<select name="status">${options(STATUSES, o.status)}</select>`)}
      ${field('N° de suivi', inp('tracking', o.tracking))}
      ${field('Taux 1 ¥ = ? ' + esc(s.currencySymbol), numInp('rateCNY', o.rateCNY, 'required min="0"'))}
    </div></fieldset>

    <fieldset><legend>Articles</legend>
      <div class="table-wrap"><table class="items-table"><thead><tr>
        <th>Article</th><th>Fournisseur</th><th>Qté</th><th>Prix unit. ¥</th><th>Poids unit. kg</th><th>Prix vente unit.</th><th class="right">Total vente</th><th></th>
      </tr></thead><tbody id="items-body"></tbody></table></div>
      <div class="toolbar" style="margin-top:8px">
        <button type="button" class="btn sm" data-add-item><i class="i i-plus"></i>Ajouter un article</button>
        <button type="button" class="btn sm" data-new-sup><i class="i i-plus"></i>Nouveau fournisseur</button>
        <span class="grow"></span>
        <label class="inline-check" style="margin:0">Marge <input type="number" id="margin-pct" value="${s.defaultMargin}" style="width:70px"> %</label>
        <button type="button" class="btn sm" data-apply-margin title="Calcule le prix de vente = prix ¥ × taux × (1 + marge)">Appliquer la marge</button>
      </div>
    </fieldset>

    <div class="grid grid-2">
      <fieldset><legend>Livraison</legend><div class="form-grid">
        ${field('Mode', `<select name="shipping.mode">${options(SHIP_MODES, o.shipping.mode)}</select>`)}
        ${field('Poids total (kg)', numInp('shipping.weightKg', o.shipping.weightKg, 'min="0"') + '<div class="hint" id="w-hint"></div>')}
        ${field('Volume (m³)', numInp('shipping.cbm', o.shipping.cbm, 'min="0"'))}
        ${field('Frais de port en Chine (¥)', numInp('domesticChinaCNY', o.domesticChinaCNY, 'min="0"'))}
        ${field('Coût transport international', numInp('shipping.intlCost', o.shipping.intlCost, 'min="0"') + '<button type="button" class="btn sm ghost" data-estimate>Estimer selon tarifs</button>')}
        ${field('Coût livraison locale', numInp('shipping.localCost', o.shipping.localCost, 'min="0"'))}
        ${field('Livraison facturée au client', numInp('shipping.charged', o.shipping.charged, 'min="0"') + '<button type="button" class="btn sm ghost" data-copy-ship>= coût réel</button>', 'span-2')}
      </div></fieldset>
      <fieldset><legend>Frais & récapitulatif</legend><div class="form-grid">
        ${field('Frais de service', numInp('serviceFee', o.serviceFee, 'min="0"'))}
        ${field('Remise', numInp('discount', o.discount, 'min="0"'))}
        ${field('Autres coûts (douane…)', numInp('extraCost', o.extraCost, 'min="0"'))}
      </div>
      <div id="order-summary"></div></fieldset>
    </div>

    ${isNew ? `<fieldset><legend>Avance reçue à la commande (optionnel)</legend><div class="form-grid">
      ${field('Montant de l\'avance', numInp('advance', '', 'min="0"') + '<div class="toolbar" style="margin:4px 0 0"><button type="button" class="btn sm ghost" data-adv="30">30 %</button><button type="button" class="btn sm ghost" data-adv="50">50 %</button><button type="button" class="btn sm ghost" data-adv="70">70 %</button><button type="button" class="btn sm ghost" data-adv="100">100 %</button></div>')}
      ${field('Moyen de paiement', `<select name="advanceMethod">${options(PAY_METHODS, 'Mobile Money')}</select>`)}
    </div></fieldset>` : ''}
    ${field('Notes internes', `<textarea name="notes">${esc(o.notes)}</textarea>`)}
  </form>`;

  openModal({
    title: isNew ? 'Nouvelle commande' : `Modifier ${esc(o.ref)}`,
    size: 'xl',
    body,
    footer: `<button class="btn" data-close>Annuler</button><button class="btn primary" form="f-order">Enregistrer la commande</button>`,
    onMount: (m, close) => {
      const f = $('#f-order', m);
      const tbody = $('#items-body', m);
      const renderItems = () => { tbody.innerHTML = items.map(itemRow).join(''); update(); };
      const snapshot = () => {
        const d = formData(f);
        return { ...o, ...d, shipping: { ...o.shipping, ...d.shipping }, items };
      };
      const update = () => {
        $$('tr[data-i]', tbody).forEach((tr) => {
          const it = items[+tr.dataset.i];
          $('[data-line]', tr).textContent = money(num(it.qty) * num(it.unitSale));
        });
        const t = itemsTotals(items);
        $('#w-hint', m).textContent = t.weight ? `Somme des articles : ${round(t.weight, 2)} kg` : '';
        const tmp = snapshot();
        const rate = num(tmp.rateCNY);
        const goods = (t.cny + num(tmp.domesticChinaCNY)) * rate;
        const ship = num(tmp.shipping.intlCost) + num(tmp.shipping.localCost);
        const total = t.sale + num(tmp.shipping.charged) + num(tmp.serviceFee) - num(tmp.discount);
        const cost = goods + ship + num(tmp.extraCost);
        const profit = total - cost;
        $('#order-summary', m).innerHTML = `
          <div class="summary-row"><span>Achat marchandises</span><span class="num">${cny(t.cny + num(tmp.domesticChinaCNY))} ≈ ${money(goods)}</span></div>
          <div class="summary-row"><span>Coût livraison</span><span class="num">${money(ship)}</span></div>
          <div class="summary-row"><span>Coût total</span><span class="num">${money(cost)}</span></div>
          <div class="summary-row total"><span>Total client</span><span class="num">${money(total)}</span></div>
          <div class="summary-row"><span>Bénéfice estimé</span><strong class="num ${profit >= 0 ? 'pos' : 'neg'}">${money(profit)} (${total ? round((profit / total) * 100, 1) : 0} %)</strong></div>`;
        f.dataset.total = total;
      };
      tbody.addEventListener('input', (e) => {
        const tr = e.target.closest('tr[data-i]'); const k = e.target.dataset.k;
        if (!tr || !k) return;
        items[+tr.dataset.i][k] = e.target.value;
        update();
      });
      tbody.addEventListener('change', (e) => {
        const tr = e.target.closest('tr[data-i]'); const k = e.target.dataset.k;
        if (tr && k) { items[+tr.dataset.i][k] = e.target.value; update(); }
      });
      f.addEventListener('input', (e) => { if (!e.target.closest('#items-body')) update(); });
      m.addEventListener('click', (e) => {
        const t = e.target.closest('button');
        if (!t) return;
        if (t.matches('[data-add-item]')) { items.push(newItem(items.at(-1)?.supplierId)); renderItems(); $$('tr[data-i]', tbody).at(-1)?.querySelector('input')?.focus(); }
        if (t.matches('[data-del-item]')) { items.splice(+t.closest('tr').dataset.i, 1); if (!items.length) items.push(newItem()); renderItems(); }
        if (t.matches('[data-apply-margin]')) {
          const pct = num($('#margin-pct', m).value), rate = num(f.rateCNY.value);
          items.forEach((it) => { if (num(it.unitCNY)) it.unitSale = roundPrice(num(it.unitCNY) * rate * (1 + pct / 100)); });
          renderItems();
        }
        if (t.matches('[data-estimate]')) {
          const mode = f['shipping.mode'].value;
          const w = num(f['shipping.weightKg'].value) || itemsTotals(items).weight;
          if (!num(f['shipping.weightKg'].value) && w) f['shipping.weightKg'].value = round(w, 2);
          const est = mode === 'sea' ? num(f['shipping.cbm'].value) * num(s.seaRatePerCbm)
            : mode === 'express' ? w * num(s.expressRatePerKg) : mode === 'air' ? w * num(s.airRatePerKg) : 0;
          f['shipping.intlCost'].value = Math.round(est);
          if (!est) toast('Renseignez le poids (ou le volume pour le maritime).');
          update();
        }
        if (t.matches('[data-copy-ship]')) { f['shipping.charged'].value = num(f['shipping.intlCost'].value) + num(f['shipping.localCost'].value); update(); }
        if (t.matches('[data-adv]')) { f.advance.value = Math.round(num(f.dataset.total) * num(t.dataset.adv) / 100); }
        if (t.matches('[data-new-client]')) openClientForm({}, (c) => { f.clientId.insertAdjacentHTML('beforeend', `<option value="${c.id}">${esc(c.name)}</option>`); f.clientId.value = c.id; });
        if (t.matches('[data-new-sup]')) openSupplierForm({}, (sup) => {
          $$('select[data-k="supplierId"]', tbody).forEach((sel) => sel.insertAdjacentHTML('beforeend', `<option value="${sup.id}">${esc(sup.name)}</option>`));
        });
      });
      renderItems();

      f.addEventListener('submit', (e) => {
        e.preventDefault();
        const d = formData(f);
        const cleanItems = items.filter((it) => String(it.name || '').trim());
        if (!cleanItems.length) { toast('Ajoutez au moins un article.', 'error'); return; }
        const { advance, advanceMethod, ...rest } = d;
        const data = { ...o, ...rest, shipping: { ...o.shipping, ...d.shipping }, items: cleanItems };
        data.history = [...(o.history || [])];
        if (isNew) {
          data.ref = nextRef('order');
          data.history.push({ date: todayISO(), status: data.status, note: 'Commande créée' });
        } else if (existing.status !== data.status) {
          data.history.push({ date: todayISO(), status: data.status, note: 'Statut modifié' });
        }
        const saved = upsert('orders', data);
        if (isNew && num(advance) > 0) {
          upsert('payments', { type: 'client', kind: 'Avance', orderId: saved.id, clientId: saved.clientId, amount: num(advance), currency: 'LOCAL', method: advanceMethod, date: saved.date });
        }
        toast(isNew ? `Commande ${saved.ref} créée` : 'Commande mise à jour', 'success');
        close();
        onSaved?.(saved);
      });
    },
  });
}

function newItem(supplierId = '') {
  return { id: uid(), name: '', link: '', variant: '', supplierId, qty: 1, unitCNY: '', weightKg: '', unitSale: '' };
}
/** Arrondit un prix de vente de façon « commerciale » selon la devise. */
export function roundPrice(v) {
  const d = settings().decimals;
  if (d > 0) return Math.ceil(v * 10) / 10;
  const step = v >= 10000 ? 500 : v >= 1000 ? 100 : 50;
  return Math.ceil(v / step) * step;
}

/* ---------------- Expédition (lot / colis groupé) ---------------- */
export function openShipmentForm(existing, onSaved) {
  const sh = existing ? structuredClone(existing) : { ref: '', forwarder: '', mode: 'air', status: 'preparation', departDate: todayISO(), etaDate: '', tracking: '', weightKg: '', cbm: '', cost: '', orderIds: [], notes: '' };
  const candidates = db.orders.filter((o) => o.status !== 'annulee' && o.status !== 'livree' && (!o.shipmentId || o.shipmentId === sh.id))
    .concat(db.orders.filter((o) => sh.orderIds.includes(o.id) && (o.status === 'livree' || o.status === 'annulee')));
  openModal({
    title: existing ? `Modifier ${esc(sh.ref)}` : 'Nouveau lot d\'expédition',
    size: 'lg',
    body: `<form id="f-ship"><div class="form-grid">
      ${field('Transitaire / cargo *', inp('forwarder', sh.forwarder, 'required placeholder="Nom du transitaire"'), 'span-2')}
      ${field('Mode', `<select name="mode">${options(SHIP_MODES, sh.mode)}</select>`)}
      ${field('Statut', `<select name="status">${options(SHIPMENT_STATUSES, sh.status)}</select>`)}
      ${field('Date de départ', inp('departDate', sh.departDate, 'type="date"'))}
      ${field('Arrivée prévue', inp('etaDate', sh.etaDate, 'type="date"'))}
      ${field('N° de suivi / conteneur', inp('tracking', sh.tracking))}
      ${field('Poids total (kg)', numInp('weightKg', sh.weightKg, 'min="0"'))}
      ${field('Volume (m³)', numInp('cbm', sh.cbm, 'min="0"'))}
      ${field('Coût total du lot (' + esc(settings().currencySymbol) + ')', numInp('cost', sh.cost, 'min="0"'))}
      ${field('Notes', `<textarea name="notes">${esc(sh.notes)}</textarea>`, 'span-all')}
    </div>
    <h3>Commandes incluses</h3>
    ${candidates.length ? `<div class="table-wrap" style="max-height:280px;overflow:auto"><table><thead><tr><th></th><th>Réf.</th><th>Client</th><th>Statut</th><th class="right">Poids</th></tr></thead><tbody>
      ${candidates.map((o) => `<tr><td><input type="checkbox" name="o_${o.id}" ${sh.orderIds.includes(o.id) ? 'checked' : ''}></td><td>${esc(o.ref)}</td><td>${esc(clientName(o.clientId))}</td><td>${esc(STATUSES.find((x) => x.id === o.status)?.label)}</td><td class="right num">${num(o.shipping?.weightKg) || '—'} kg</td></tr>`).join('')}
    </tbody></table></div>` : '<p class="muted">Aucune commande disponible.</p>'}
    </form>`,
    footer: `<button class="btn" data-close>Annuler</button><button class="btn primary" form="f-ship">Enregistrer</button>`,
    onMount: (m, close) => $('#f-ship', m).addEventListener('submit', (e) => {
      e.preventDefault();
      const d = formData(e.target);
      const orderIds = Object.keys(d).filter((k) => k.startsWith('o_') && d[k]).map((k) => k.slice(2));
      Object.keys(d).filter((k) => k.startsWith('o_')).forEach((k) => delete d[k]);
      const data = { ...sh, ...d, orderIds };
      if (!data.ref) data.ref = nextRef('shipment');
      const saved = upsert('shipments', data);
      db.orders.forEach((o) => {
        if (orderIds.includes(o.id)) o.shipmentId = saved.id;
        else if (o.shipmentId === saved.id) o.shipmentId = '';
      });
      if (!num(saved.weightKg)) {
        const w = orderIds.reduce((s, id) => s + num(get('orders', id)?.shipping?.weightKg), 0);
        if (w) saved.weightKg = round(w, 2);
      }
      upsert('shipments', saved);
      toast('Lot enregistré', 'success');
      close();
      onSaved?.(saved);
    }),
  });
}
