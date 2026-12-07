// Données (copie locale dans le navigateur, synchronisée avec Supabase par cloud.js) et calculs métier.
import { uid, todayISO, num, sum, round, fmtNumber, fmtDate, esc } from './utils.js';

const LEGACY_KEY = 'gc_data_v1';
let KEY = LEGACY_KEY; // une copie par compte : gc_data_v1:<id utilisateur>
export const COLLECTIONS = ['clients', 'suppliers', 'orders', 'payments', 'shipments', 'docs'];
export const VERSION = 1;

/* ---------- Référentiels ---------- */
export const STATUSES = [
  { id: 'devis', label: 'Devis', color: '#8f8c86' },
  { id: 'confirmee', label: 'Confirmée', color: '#6f8fb3' },
  { id: 'payee_fournisseur', label: 'Payée fournisseur', color: '#9a83b5' },
  { id: 'expediee_chine', label: 'Expédiée de Chine', color: '#4f9cb0' },
  { id: 'en_transit', label: 'En transit', color: '#c99a45' },
  { id: 'arrivee', label: 'Arrivée / disponible', color: '#5aa892' },
  { id: 'livree', label: 'Livrée', color: '#6aa86a' },
  { id: 'annulee', label: 'Annulée', color: '#c0605a' },
];
export const statusOf = (id) => STATUSES.find((s) => s.id === id) || STATUSES[0];
export const ACTIVE_STATUSES = ['confirmee', 'payee_fournisseur', 'expediee_chine', 'en_transit', 'arrivee'];

export const SHIPMENT_STATUSES = [
  { id: 'preparation', label: 'En préparation', order: 'payee_fournisseur' },
  { id: 'expedie', label: 'Expédié de Chine', order: 'expediee_chine' },
  { id: 'en_transit', label: 'En transit', order: 'en_transit' },
  { id: 'arrive', label: 'Arrivé', order: 'arrivee' },
  { id: 'livre', label: 'Livré / distribué', order: 'livree' },
];

export const PAY_TYPES = {
  client: { label: 'Encaissement client', short: 'Client', badge: 'green' },
  supplier: { label: 'Paiement fournisseur', short: 'Fournisseur', badge: 'purple' },
  shipping: { label: 'Livraison / transitaire', short: 'Livraison', badge: 'blue' },
  expense: { label: 'Autre dépense', short: 'Dépense', badge: 'orange' },
};
export const CLIENT_PAY_KINDS = ['Avance', 'Acompte', 'Solde', 'Remboursement'];
export const PAY_METHODS = ['Espèces', 'Mobile Money', 'Orange Money', 'Wave', 'MTN MoMo', 'Moov Money', 'Virement bancaire', 'Alipay', 'WeChat Pay', 'Carte bancaire', 'PayPal', 'Western Union', 'Autre'];
export const PLATFORMS = ['1688', 'Alibaba', 'Taobao', 'Pinduoduo', 'AliExpress', 'Tmall', 'JD.com', 'Made-in-China', 'Fournisseur direct', 'Autre'];
export const SHIP_MODES = [
  { id: 'air', label: 'Aérien' },
  { id: 'sea', label: 'Maritime' },
  { id: 'express', label: 'Express (DHL, FedEx…)' },
  { id: 'local', label: 'Livraison locale uniquement' },
];
export const shipModeLabel = (id) => SHIP_MODES.find((m) => m.id === id)?.label || '—';
export const CURRENCIES = [
  { code: 'XOF', symbol: 'FCFA', decimals: 0 },
  { code: 'XAF', symbol: 'FCFA', decimals: 0 },
  { code: 'EUR', symbol: '€', decimals: 2 },
  { code: 'USD', symbol: '$', decimals: 2 },
  { code: 'MAD', symbol: 'DH', decimals: 2 },
  { code: 'DZD', symbol: 'DA', decimals: 0 },
  { code: 'TND', symbol: 'DT', decimals: 3 },
  { code: 'GNF', symbol: 'GNF', decimals: 0 },
  { code: 'CDF', symbol: 'FC', decimals: 0 },
  { code: 'HTG', symbol: 'G', decimals: 2 },
  { code: 'CAD', symbol: '$CA', decimals: 2 },
  { code: 'CHF', symbol: 'CHF', decimals: 2 },
  { code: 'MGA', symbol: 'Ar', decimals: 0 },
];

export const DEFAULT_SETTINGS = {
  businessName: 'Mon Business Import',
  ownerName: '',
  phone: '',
  email: '',
  address: '',
  currency: 'XOF',
  currencySymbol: 'FCFA',
  decimals: 0,
  rateCNY: 85, // 1 CNY = X devise locale
  rateUSD: 600, // 1 USD = X devise locale
  defaultMargin: 20, // %
  defaultServiceFeePct: 0,
  airRatePerKg: 8000,
  seaRatePerCbm: 250000,
  expressRatePerKg: 15000,
  defaultLeadDays: 21,
  orderPrefix: 'CMD',
  shipmentPrefix: 'LOT',
  invoicePrefix: 'FAC',
  proformaPrefix: 'PRO',
  receiptPrefix: 'REC',
  proformaValidityDays: 15,
  invoiceDueDays: 0,
  paymentTerms: 'Une avance de 50 % est demandée pour lancer la commande auprès du fournisseur. Le solde est payable à la livraison.',
  invoiceNotes: 'Merci pour votre confiance. Les délais de livraison sont donnés à titre indicatif.',
  whatsappTemplate:
    'Bonjour {client}, voici le point sur votre commande {ref} :\n• Statut : {statut}\n• Total : {total}\n• Déjà payé : {paye}\n• Reste à payer : {reste}\n{suivi}\nMerci pour votre confiance ! — {entreprise}',
  theme: 'auto',
  pinHash: '',
  lastBackup: '',
  gistId: '',
  gistToken: '',
  lastSync: '',
};

/* ---------- Base de données ---------- */
const empty = () => ({
  version: VERSION,
  settings: { ...DEFAULT_SETTINGS },
  clients: [],
  suppliers: [],
  orders: [],
  payments: [],
  shipments: [],
  docs: [],
  counters: {},
  updatedAt: new Date().toISOString(),
});

function migrate(d) {
  const base = empty();
  const out = { ...base, ...d, settings: { ...DEFAULT_SETTINGS, ...(d.settings || {}) } };
  for (const k of ['clients', 'suppliers', 'orders', 'payments', 'shipments', 'docs']) if (!Array.isArray(out[k])) out[k] = [];
  out.version = VERSION;
  return out;
}

function load() {
  try {
    const raw = localStorage.getItem(KEY);
    if (raw) return migrate(JSON.parse(raw));
  } catch (e) {
    console.error('Lecture des données impossible', e);
  }
  return empty();
}

export let db = load();
const listeners = new Set();
export const onChange = (fn) => listeners.add(fn);

function persist() {
  try {
    localStorage.setItem(KEY, JSON.stringify(db));
  } catch (e) {
    alert('Espace de stockage plein : exportez une sauvegarde puis supprimez d\'anciennes données.');
    throw e;
  }
}

let syncHook = null; // fourni par cloud.js : met les changements en file d'envoi
export const setSyncHook = (fn) => { syncHook = fn; };

export function save() {
  db.updatedAt = new Date().toISOString();
  persist();
  syncHook?.();
  listeners.forEach((fn) => fn());
}

/** Bascule sur la copie locale d'un compte (sans réseau : affichage immédiat). */
export function openAccount(userId) {
  KEY = `${LEGACY_KEY}:${userId}`;
  db = load();
}
/** Remplace les données par celles du serveur, sans les renvoyer. */
export function setDb(data) {
  db = migrate(data);
  persist();
  listeners.forEach((fn) => fn());
}
/** Enregistre localement un changement reçu d'un autre appareil. */
export function commitRemote() {
  persist();
  listeners.forEach((fn) => fn());
}
/** Données utilisées sans compte sur cet appareil, pour les importer au premier login. */
export function legacyData() {
  try {
    const d = JSON.parse(localStorage.getItem(LEGACY_KEY) || 'null');
    return d && ((d.orders || []).length || (d.clients || []).length) ? migrate(d) : null;
  } catch { return null; }
}

export const settings = () => db.settings;
export function updateSettings(patch) {
  Object.assign(db.settings, patch);
  save();
}
export const all = (col) => db[col];
export const get = (col, id) => db[col].find((x) => x.id === id);

export function upsert(col, obj) {
  const now = new Date().toISOString();
  if (obj.id && get(col, obj.id)) {
    const i = db[col].findIndex((x) => x.id === obj.id);
    db[col][i] = { ...db[col][i], ...obj, updatedAt: now };
    save();
    return db[col][i];
  }
  const item = { ...obj, id: obj.id || uid(), createdAt: now, updatedAt: now };
  db[col].push(item);
  save();
  return item;
}

export function remove(col, id) {
  db[col] = db[col].filter((x) => x.id !== id);
  if (col === 'orders') {
    db.payments = db.payments.filter((p) => p.orderId !== id);
    db.shipments.forEach((s) => { s.orderIds = (s.orderIds || []).filter((o) => o !== id); });
  }
  if (col === 'shipments') db.orders.forEach((o) => { if (o.shipmentId === id) o.shipmentId = ''; });
  // Les documents émis restent (obligation de conservation) : on garde la copie, seul le lien disparaît.
  if (col === 'orders') db.docs.forEach((d) => { if (d.orderId === id) d.orderId = ''; });
  if (col === 'payments') db.docs.forEach((d) => { if (d.paymentId === id) d.paymentId = ''; });
  save();
}

export function replaceAll(data) {
  db = migrate(data);
  save();
}

export function nextRef(kind) {
  const S = db.settings;
  const prefix = { shipment: S.shipmentPrefix, facture: S.invoicePrefix, proforma: S.proformaPrefix, recu: S.receiptPrefix }[kind] || S.orderPrefix;
  const year = new Date().getFullYear();
  const key = `${kind}-${year}`;
  // Le plus grand numéro déjà utilisé (y compris arrivé d'un autre appareil) : jamais de doublon.
  const list = kind === 'order' ? db.orders : kind === 'shipment' ? db.shipments : db.docs.filter((d) => d.type === kind);
  const re = new RegExp(`^${prefix.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}-${year}-(\\d+)$`);
  const used = Math.max(0, ...list.map((x) => Number((re.exec(x.ref || '') || [])[1]) || 0));
  db.counters[key] = Math.max(db.counters[key] || 0, used) + 1;
  return `${prefix}-${year}-${String(db.counters[key]).padStart(4, '0')}`;
}

/* ---------- Formatage monétaire ---------- */
export function money(v, { sign = false } = {}) {
  const s = db.settings;
  const n = num(v);
  const txt = `${fmtNumber(Math.abs(n), s.decimals)} ${s.currencySymbol}`;
  return (n < 0 ? '-' : sign && n > 0 ? '+' : '') + txt;
}
export const cny = (v) => `¥ ${fmtNumber(v, 2)}`;
export const moneyIn = (amount, currency) => (currency === 'CNY' ? cny(amount) : currency === 'USD' ? `$ ${fmtNumber(amount, 2)}` : money(amount));

/** Valeur d'un paiement en devise locale (signée : remboursement = négatif). */
export function payLocal(p) {
  const a = num(p.amount);
  const v = p.currency === 'CNY' || p.currency === 'USD' ? a * num(p.rate || (p.currency === 'CNY' ? db.settings.rateCNY : db.settings.rateUSD)) : a;
  return p.kind === 'Remboursement' ? -v : v;
}
/** Valeur d'un paiement en CNY. */
export function payCNY(p) {
  if (p.currency === 'CNY') return num(p.amount);
  const local = payLocal(p);
  return local / num(p.rate || db.settings.rateCNY || 1);
}

/* ---------- Calculs commande ---------- */
export const orderPayments = (orderId) => db.payments.filter((p) => p.orderId === orderId);

export function itemsTotals(items = []) {
  return {
    qty: sum(items, (i) => i.qty),
    cny: sum(items, (i) => num(i.qty) * num(i.unitCNY)),
    sale: sum(items, (i) => num(i.qty) * num(i.unitSale)),
    weight: sum(items, (i) => num(i.qty) * num(i.weightKg)),
  };
}

export function orderCalc(o) {
  const rate = num(o.rateCNY) || num(db.settings.rateCNY);
  const it = itemsTotals(o.items);
  const ship = o.shipping || {};
  const cancelled = o.status === 'annulee';
  const pays = orderPayments(o.id);

  const goodsCostEst = it.cny * rate + num(o.domesticChinaCNY) * rate;
  const supplierPays = pays.filter((p) => p.type === 'supplier');
  const supplierPaidLocal = sum(supplierPays, payLocal);
  const supplierPaidCNY = sum(supplierPays, payCNY);
  const supplierCNYDue = round(it.cny + num(o.domesticChinaCNY) - supplierPaidCNY, 2);
  // Coût réel des marchandises = montant effectivement payé quand le fournisseur est soldé.
  const goodsCost = supplierPays.length && supplierCNYDue <= 0.01 ? supplierPaidLocal : goodsCostEst;

  const shipCost = num(ship.intlCost) + num(ship.localCost);
  const shippingPaid = sum(pays.filter((p) => p.type === 'shipping'), payLocal);
  const expensesPaid = sum(pays.filter((p) => p.type === 'expense'), payLocal);
  const extraCost = num(o.extraCost);

  const total = cancelled ? 0 : it.sale + num(ship.charged) + num(o.serviceFee) - num(o.discount);
  const clientPaid = sum(pays.filter((p) => p.type === 'client'), payLocal);
  const balance = cancelled ? -clientPaid : total - clientPaid;
  const totalCost = goodsCost + shipCost + extraCost + expensesPaid;
  const profit = cancelled ? clientPaid - supplierPaidLocal - shippingPaid - expensesPaid : total - totalCost;

  let payStatus = 'impaye';
  if (cancelled) payStatus = clientPaid > 0.5 ? 'a_rembourser' : 'annule';
  else if (clientPaid > 0 && balance <= 0.5) payStatus = 'solde';
  else if (clientPaid > 0) payStatus = 'avance';

  return {
    rate, ...it, goodsCostEst, goodsCost, supplierPaidLocal, supplierPaidCNY,
    supplierCNYDue: cancelled ? 0 : supplierCNYDue,
    shipCost, shippingPaid, shippingDue: Math.max(0, shipCost - shippingPaid), expensesPaid, extraCost,
    total, clientPaid, balance, totalCost, profit,
    margin: total ? (profit / total) * 100 : 0,
    paidPct: total ? Math.min(100, (clientPaid / total) * 100) : 0,
    payStatus, cancelled,
    overdue: !!o.expectedDate && o.expectedDate < todayISO() && !['livree', 'annulee'].includes(o.status),
  };
}

export const PAY_STATUS = {
  impaye: { label: 'Non payé', badge: 'red' },
  avance: { label: 'Avance', badge: 'orange' },
  solde: { label: 'Soldé', badge: 'green' },
  annule: { label: 'Annulée', badge: '' },
  a_rembourser: { label: 'À rembourser', badge: 'red' },
};

export function statusBadge(id) {
  const s = statusOf(id);
  return `<span class="status"><span class="dot" style="background:${s.color}"></span>${esc(s.label)}</span>`;
}
export function payBadge(calc) {
  const p = PAY_STATUS[calc.payStatus];
  return `<span class="stamp s-${calc.payStatus}">${p.label}</span>`;
}

export function clientName(id) { return get('clients', id)?.name || '—'; }
export function supplierName(id) { return get('suppliers', id)?.name || '—'; }

export function clientStats(clientId) {
  const orders = db.orders.filter((o) => o.clientId === clientId);
  const calcs = orders.map(orderCalc);
  return {
    orders: orders.length,
    total: sum(calcs, (c) => c.total),
    paid: sum(calcs, (c) => c.clientPaid),
    balance: sum(calcs.filter((c) => !c.cancelled), (c) => c.balance),
    profit: sum(calcs, (c) => c.profit),
    last: orders.map((o) => o.date).sort().at(-1),
  };
}

export function supplierStats(supplierId) {
  // Montants achetés (lignes d'articles rattachées au fournisseur) et paiements.
  let purchasedCNY = 0;
  const orderIds = new Set();
  for (const o of db.orders) {
    if (o.status === 'annulee') continue;
    for (const i of o.items || []) {
      if (i.supplierId === supplierId) { purchasedCNY += num(i.qty) * num(i.unitCNY); orderIds.add(o.id); }
    }
    // Les frais de port en Chine sont attribués au fournisseur du premier article.
    if (o.items?.find((i) => i.supplierId)?.supplierId === supplierId) purchasedCNY += num(o.domesticChinaCNY);
  }
  const pays = db.payments.filter((p) => p.type === 'supplier' && p.supplierId === supplierId);
  const paidCNY = sum(pays, payCNY);
  return { orders: orderIds.size, purchasedCNY, paidCNY, dueCNY: purchasedCNY - paidCNY, paidLocal: sum(pays, payLocal) };
}

/** Texte du message WhatsApp pour une commande. */
export function whatsappText(o) {
  const c = orderCalc(o);
  const client = get('clients', o.clientId);
  const s = db.settings;
  return s.whatsappTemplate
    .replaceAll('{client}', client?.name || '')
    .replaceAll('{ref}', o.ref)
    .replaceAll('{statut}', statusOf(o.status).label)
    .replaceAll('{total}', money(c.total))
    .replaceAll('{paye}', money(c.clientPaid))
    .replaceAll('{reste}', money(Math.max(0, c.balance)))
    .replaceAll('{date}', fmtDate(o.expectedDate))
    .replaceAll('{suivi}', o.tracking ? `• N° de suivi : ${o.tracking}` : '')
    .replaceAll('{entreprise}', s.businessName);
}
export function whatsappLink(phone, text) {
  const digits = String(phone || '').replace(/[^\d]/g, '');
  return `https://wa.me/${digits}?text=${encodeURIComponent(text)}`;
}

/* ---------- Données de démonstration ---------- */
export function loadDemo() {
  const d = empty();
  d.settings = { ...db.settings };
  const S = d.settings;
  const mk = (o) => ({ id: uid(), createdAt: new Date().toISOString(), updatedAt: new Date().toISOString(), ...o });
  const clients = [
    mk({ name: 'Aïcha Diallo', phone: '+221 77 123 45 67', city: 'Dakar', notes: 'Cliente fidèle — vêtements' }),
    mk({ name: 'Moussa Traoré', phone: '+225 07 22 33 44 55', city: 'Abidjan', notes: 'Électronique' }),
    mk({ name: 'Fatou Ndiaye', phone: '+221 76 555 12 12', city: 'Thiès' }),
    mk({ name: 'Jean-Marc Kouassi', phone: '+225 05 98 76 54 32', city: 'Bouaké', notes: 'Revendeur' }),
  ];
  const suppliers = [
    mk({ name: 'Guangzhou Fashion Co.', platform: '1688', wechat: 'gzfashion88', city: 'Guangzhou' }),
    mk({ name: 'Shenzhen Tech Store', platform: 'Alibaba', wechat: 'sztech_store', city: 'Shenzhen' }),
    mk({ name: 'Yiwu Home Goods', platform: 'Taobao', wechat: 'yiwuhome', city: 'Yiwu' }),
  ];
  d.clients = clients;
  d.suppliers = suppliers;
  const statuses = ['livree', 'livree', 'arrivee', 'en_transit', 'expediee_chine', 'payee_fournisseur', 'confirmee', 'devis', 'livree', 'en_transit'];
  const products = [
    ['Robe wax brodée', 0, 45, 0.4], ['Écouteurs Bluetooth', 1, 38, 0.15], ['Montre connectée', 1, 120, 0.2],
    ['Sac à main cuir', 0, 85, 0.8], ['Set de cuisine 12 pièces', 2, 160, 3.5], ['Perruque naturelle', 0, 210, 0.3],
    ['Ventilateur USB', 2, 25, 0.5], ['Coque iPhone', 1, 6, 0.05], ['Chaussures sport', 0, 95, 1.1], ['Lampe LED solaire', 2, 32, 0.6],
  ];
  d.counters[`order-${new Date().getFullYear()}`] = 0;
  for (let i = 0; i < 10; i++) {
    const [name, sup, price, w] = products[i];
    const qty = 1 + (i % 4) * 2;
    const date = todayISO(-(i * 17 + 3));
    const unitSale = Math.round((price * S.rateCNY * 1.35) / 100) * 100;
    const weightKg = round(qty * w, 2);
    const o = mk({
      ref: `${S.orderPrefix}-${new Date().getFullYear()}-${String(i + 1).padStart(4, '0')}`,
      clientId: clients[i % clients.length].id,
      date,
      expectedDate: statuses[i] === 'livree' ? todayISO(-(i * 17 + 3) + 25) : todayISO(i === 2 ? -3 : 4 + i),
      status: statuses[i],
      rateCNY: S.rateCNY,
      items: [{ id: uid(), name, link: '', variant: '', supplierId: suppliers[sup].id, qty, unitCNY: price, unitSale, weightKg: w }],
      shipping: { mode: i % 3 === 0 ? 'sea' : 'air', weightKg, cbm: 0, intlCost: Math.round(weightKg * S.airRatePerKg), localCost: 1000, charged: Math.round(weightKg * S.airRatePerKg * 1.2) + 1000 },
      serviceFee: 0, discount: 0, extraCost: 0, domesticChinaCNY: 10,
      tracking: i < 5 ? `YT${2026000 + i * 731}` : '',
      notes: '',
      history: [{ date, status: 'confirmee', note: 'Commande créée' }],
    });
    d.counters[`order-${new Date().getFullYear()}`] = i + 1;
    d.orders.push(o);
    const c = { o, total: o.items[0].unitSale * qty + o.shipping.charged };
    if (statuses[i] !== 'devis') {
      d.payments.push(mk({ type: 'client', kind: 'Avance', orderId: o.id, clientId: o.clientId, amount: Math.round(c.total * 0.5), currency: 'LOCAL', method: 'Wave', date }));
      d.payments.push(mk({ type: 'supplier', kind: '', orderId: o.id, supplierId: suppliers[sup].id, amount: price * qty + 10, currency: 'CNY', rate: S.rateCNY, method: 'Alipay', date: todayISO(-(i * 17 + 2)) }));
    }
    if (statuses[i] === 'livree') {
      d.payments.push(mk({ type: 'client', kind: 'Solde', orderId: o.id, clientId: o.clientId, amount: c.total - Math.round(c.total * 0.5), currency: 'LOCAL', method: 'Orange Money', date: todayISO(-(i * 17 - 20)) }));
      d.payments.push(mk({ type: 'shipping', kind: '', orderId: o.id, amount: o.shipping.intlCost + o.shipping.localCost, currency: 'LOCAL', method: 'Espèces', date: todayISO(-(i * 17 - 18)) }));
    }
  }
  d.shipments.push(mk({
    ref: `${S.shipmentPrefix}-${new Date().getFullYear()}-0001`, forwarder: 'Cargo Express Guangzhou', mode: 'air', status: 'en_transit',
    departDate: todayISO(-6), etaDate: todayISO(8), tracking: 'CE-889211', weightKg: 6.5, cbm: 0, cost: 52000,
    orderIds: d.orders.filter((o) => o.status === 'en_transit').map((o) => o.id), notes: '',
  }));
  d.counters[`shipment-${new Date().getFullYear()}`] = 1;
  d.orders.filter((o) => o.status === 'en_transit').forEach((o) => { o.shipmentId = d.shipments[0].id; });
  d.payments.push(mk({ type: 'expense', kind: '', amount: 15000, currency: 'LOCAL', method: 'Mobile Money', date: todayISO(-4), note: 'Crédit internet / publicité Facebook' }));
  replaceAll(d);
  // Quelques documents émis, pour voir l'écran Factures et reçus rempli
  db.orders.filter((o) => o.status === 'devis').forEach((o) => docForOrder(o, 'proforma'));
  db.orders.filter((o) => ['livree', 'arrivee'].includes(o.status)).forEach((o) => docForOrder(o, 'facture'));
  db.payments.filter((p) => p.type === 'client').slice(0, 4).forEach(receiptForPayment);
}


/* ---------- Facturation : factures, factures proforma, reçus ---------- */
export const DOC_TYPES = {
  facture: { label: 'Facture', title: 'FACTURE', plural: 'Factures' },
  proforma: { label: 'Proforma', title: 'FACTURE PROFORMA', plural: 'Proformas' },
  recu: { label: 'Reçu', title: 'REÇU DE PAIEMENT', plural: 'Reçus' },
};

/** Montants d'un document. Une facture liée à une commande suit les paiements de la commande. */
export function docCalc(d) {
  if (d.type === 'recu') {
    const amount = num(d.amount);
    return { sub: amount, total: amount, paid: amount, balance: 0, state: d.cancelled ? 'annule' : 'recu' };
  }
  const sub = sum(d.items || [], (i) => num(i.qty) * num(i.price));
  const total = sub + num(d.shipping) + num(d.serviceFee) - num(d.discount);
  const order = d.orderId ? get('orders', d.orderId) : null;
  const paid = d.type === 'facture' ? (order ? orderCalc(order).clientPaid : num(d.paid)) : 0;
  const balance = round(total - paid, 2);
  let state;
  if (d.cancelled) state = 'annule';
  else if (d.type === 'proforma') state = d.convertedTo ? 'convertie' : d.validUntil && d.validUntil < todayISO() ? 'expiree' : 'valide';
  else state = balance <= 0.5 ? 'payee' : paid > 0 ? 'partielle' : 'impayee';
  return { sub, total, paid, balance, state };
}

export const DOC_STATES = {
  payee: { label: 'Payée', cls: 's-solde' },
  partielle: { label: 'Partielle', cls: 's-avance' },
  impayee: { label: 'Impayée', cls: 's-impaye' },
  valide: { label: 'Valide', cls: 's-avance' },
  expiree: { label: 'Expirée', cls: 's-impaye' },
  convertie: { label: 'Facturée', cls: 's-solde' },
  recu: { label: 'Encaissé', cls: 's-solde' },
  annule: { label: 'Annulé', cls: 's-annule' },
};
export const docStamp = (d) => { const st = DOC_STATES[docCalc(d).state]; return `<span class="stamp ${st.cls}">${st.label}</span>`; };

/** Lignes et montants d'une commande, prêts à copier dans un document. */
export function docLinesFromOrder(o) {
  return {
    clientId: o.clientId,
    orderId: o.id,
    items: (o.items || []).filter((i) => i.name).map((i) => ({ name: i.name, detail: i.variant || '', qty: num(i.qty) || 1, price: num(i.unitSale) })),
    shipping: num(o.shipping?.charged),
    serviceFee: num(o.serviceFee),
    discount: num(o.discount),
  };
}

/** Facture ou proforma d'une commande : réutilise le document déjà émis (même numéro) et le met à jour. */
export function docForOrder(o, type) {
  const existing = db.docs.find((d) => d.orderId === o.id && d.type === type && !d.cancelled && !(type === 'proforma' && d.convertedTo));
  const S = db.settings;
  const base = docLinesFromOrder(o);
  if (existing) return upsert('docs', { ...existing, ...base });
  const date = todayISO();
  return upsert('docs', {
    type, ref: nextRef(type), date, ...base,
    validUntil: type === 'proforma' ? todayISO(num(S.proformaValidityDays) || 15) : '',
    dueDate: type === 'facture' && num(S.invoiceDueDays) ? todayISO(num(S.invoiceDueDays)) : '',
    notes: '',
  });
}

/** Reçu numéroté d'un encaissement : créé une seule fois, puis réimprimé avec le même numéro. */
export function receiptForPayment(p) {
  const existing = db.docs.find((d) => d.type === 'recu' && d.paymentId === p.id);
  const order = p.orderId ? get('orders', p.orderId) : null;
  const data = {
    type: 'recu', clientId: p.clientId || order?.clientId || '', orderId: p.orderId || '', paymentId: p.id,
    date: p.date, amount: Math.abs(payLocal(p)), method: p.method, reference: p.reference || '',
    object: [p.kind || PAY_TYPES[p.type]?.label, order ? `commande ${order.ref}` : ''].filter(Boolean).join(' — '),
    notes: p.note || '',
  };
  if (existing) return upsert('docs', { ...existing, ...data });
  return upsert('docs', { ...data, ref: nextRef('recu') });
}

/** Proforma → facture : nouvelle facture avec les mêmes lignes, la proforma est marquée « facturée ». */
export function convertProforma(pf) {
  const { id, ref, createdAt, updatedAt, validUntil, convertedTo, cancelled, ...rest } = structuredClone(pf);
  const S = db.settings;
  const inv = upsert('docs', { ...rest, type: 'facture', ref: nextRef('facture'), date: todayISO(), fromProforma: pf.id,
    dueDate: num(S.invoiceDueDays) ? todayISO(num(S.invoiceDueDays)) : '' });
  upsert('docs', { ...pf, convertedTo: inv.id });
  return inv;
}
