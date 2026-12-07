// Documents imprimables : factures, factures proforma, reçus (numérotés et enregistrés), devis et bons de livraison.
import { $, esc, fmtDate, num, fmtNumber } from './utils.js';
import { settings, get, orderCalc, orderPayments, payLocal, money, statusOf, DOC_TYPES, docCalc, docForOrder, receiptForPayment } from './store.js';

function header(title, ref, date) {
  const s = settings();
  return `<div class="doc-head">
    <div><h1>${esc(s.businessName)}</h1>
      <div>${esc(s.ownerName)}</div><div>${esc(s.address)}</div>
      <div>${esc(s.phone)} ${s.email ? '· ' + esc(s.email) : ''}</div></div>
    <div style="text-align:right"><h2 style="margin:0;font-size:1.3rem">${esc(title)}</h2>
      <div><strong>N° ${esc(ref)}</strong></div><div>Date : ${fmtDate(date)}</div></div>
  </div>`;
}

function clientBlock(clientId, label = '') {
  const c = get('clients', clientId) || { name: label };
  return `<div style="margin-bottom:16px"><div style="color:#75726c;font-size:12px">Client</div>
    <strong>${esc(c.name || '—')}</strong><div>${esc(c.phone)}</div><div>${esc([c.address, c.city].filter(Boolean).join(', '))}</div></div>`;
}

function print(html) {
  $('#print-root').innerHTML = `<div class="doc">${html}</div>`;
  setTimeout(() => window.print(), 50);
}

/** kind : 'devis' | 'facture' | 'livraison' */
export function printOrder(order, kind = 'facture') {
  if (kind === 'facture' || kind === 'proforma') return printDoc(docForOrder(order, kind));
  const c = orderCalc(order);
  const s = settings();
  const titles = { devis: 'DEVIS', facture: 'FACTURE', livraison: 'BON DE LIVRAISON' };
  const showPrices = kind !== 'livraison';
  const rows = (order.items || []).map((it) => `<tr>
    <td>${esc(it.name)}${it.variant ? `<br><small>${esc(it.variant)}</small>` : ''}</td>
    <td class="right">${fmtNumber(it.qty, 0)}</td>
    ${showPrices ? `<td class="right num">${money(it.unitSale)}</td><td class="right num">${money(num(it.qty) * num(it.unitSale))}</td>` : '<td class="center">☐</td>'}
  </tr>`).join('');
  const ship = order.shipping || {};
  const pays = orderPayments(order.id).filter((p) => p.type === 'client');
  const ref = kind === 'facture' ? order.ref.replace(s.orderPrefix, 'FAC') : kind === 'devis' ? order.ref.replace(s.orderPrefix, 'DEV') : order.ref.replace(s.orderPrefix, 'BL');
  let stamp = '';
  if (kind === 'facture') {
    stamp = c.payStatus === 'solde' ? '<span class="stamp" style="color:#c23f1d">PAYÉ</span>'
      : c.clientPaid > 0 ? '<span class="stamp" style="color:#c23f1d;border-style:dashed">AVANCE REÇUE</span>' : '<span class="stamp" style="color:#75726c">NON PAYÉ</span>';
  }
  print(`${header(titles[kind], ref, kind === 'livraison' ? new Date().toISOString() : order.date)}
    <div style="display:flex;justify-content:space-between;align-items:flex-start">${clientBlock(order.clientId)}
      <div style="text-align:right">Commande : <strong>${esc(order.ref)}</strong><br>Statut : ${esc(statusOf(order.status).label)}
      ${order.tracking ? `<br>Suivi : ${esc(order.tracking)}` : ''}${order.expectedDate ? `<br>Livraison prévue : ${fmtDate(order.expectedDate)}` : ''}<br><br>${stamp}</div></div>
    <table><thead><tr><th>Désignation</th><th class="right">Qté</th>${showPrices ? '<th class="right">Prix unitaire</th><th class="right">Total</th>' : '<th class="center">Reçu</th>'}</tr></thead><tbody>${rows}</tbody></table>
    ${showPrices ? `<div class="totals">
      <div><span>Sous-total articles</span><span>${money(c.sale)}</span></div>
      ${num(ship.charged) ? `<div><span>Livraison</span><span>${money(ship.charged)}</span></div>` : ''}
      ${num(order.serviceFee) ? `<div><span>Frais de service</span><span>${money(order.serviceFee)}</span></div>` : ''}
      ${num(order.discount) ? `<div><span>Remise</span><span>-${money(order.discount)}</span></div>` : ''}
      <div class="grand"><span>TOTAL</span><span>${money(c.total)}</span></div>
      ${kind === 'facture' ? `<div><span>Déjà payé</span><span>${money(c.clientPaid)}</span></div>
      <div style="font-weight:700"><span>Reste à payer</span><span>${money(Math.max(0, c.balance))}</span></div>` : ''}
    </div>` : ''}
    ${kind === 'facture' && pays.length ? `<h3 style="margin-top:20px">Paiements reçus</h3><table><thead><tr><th>Date</th><th>Nature</th><th>Moyen</th><th class="right">Montant</th></tr></thead><tbody>
      ${pays.map((p) => `<tr><td>${fmtDate(p.date)}</td><td>${esc(p.kind || '')}</td><td>${esc(p.method)}</td><td class="right">${money(payLocal(p))}</td></tr>`).join('')}</tbody></table>` : ''}
    ${kind === 'devis' ? '<p style="margin-top:20px">Devis valable 7 jours. Une avance est demandée pour lancer la commande auprès du fournisseur.</p>' : ''}
    ${kind === 'livraison' ? '<div style="display:flex;justify-content:space-between;margin-top:50px"><div>Signature du livreur</div><div>Signature du client</div></div>' : ''}
    <div class="foot">${esc(s.invoiceNotes)}</div>`);
}

/** Reçu d'un paiement enregistré : numéro attribué une fois, puis réutilisé. */
export function printReceipt(p) {
  printDoc(receiptForPayment(p));
}

/* ---------- Montant en toutes lettres (français) ---------- */
const UNITS = ['zéro', 'un', 'deux', 'trois', 'quatre', 'cinq', 'six', 'sept', 'huit', 'neuf', 'dix', 'onze', 'douze', 'treize', 'quatorze', 'quinze', 'seize'];
const TENS = ['', 'dix', 'vingt', 'trente', 'quarante', 'cinquante', 'soixante'];
function below100(n) {
  if (n <= 16) return UNITS[n];
  if (n < 20) return 'dix-' + UNITS[n - 10];
  if (n < 70) { const t = Math.floor(n / 10), u = n % 10; return TENS[t] + (u === 0 ? '' : u === 1 ? '-et-un' : '-' + UNITS[u]); }
  if (n < 80) return 'soixante' + (n === 71 ? '-et-onze' : '-' + below100(n - 60));
  if (n === 80) return 'quatre-vingts';
  return 'quatre-vingt-' + below100(n - 80);
}
function below1000(n) {
  const h = Math.floor(n / 100), r = n % 100;
  const head = h === 0 ? '' : h === 1 ? 'cent' : UNITS[h] + '-cent' + (r === 0 ? 's' : '');
  return [head, r ? below100(r) : ''].filter(Boolean).join('-');
}
export function enLettres(value) {
  let n = Math.round(Math.abs(Number(value) || 0));
  if (n === 0) return 'zéro';
  const parts = [];
  for (const [size, one, many] of [[1e9, 'un-milliard', 'milliards'], [1e6, 'un-million', 'millions']]) {
    const q = Math.floor(n / size);
    if (q) { parts.push(q === 1 ? one : below1000(q) + '-' + many); n %= size; }
  }
  const k = Math.floor(n / 1000);
  if (k) { parts.push(k === 1 ? 'mille' : below1000(k).replace(/(cent|vingt)s$/, '$1') + '-mille'); n %= 1000; }
  if (n) parts.push(below1000(n));
  return parts.join('-');
}
const amountWords = (v) => {
  const s = settings();
  const w = enLettres(v);
  return `${w.charAt(0).toUpperCase()}${w.slice(1)} ${s.currency === 'XOF' || s.currency === 'XAF' ? 'francs CFA' : s.currencySymbol}`;
};

/** Facture, facture proforma ou reçu enregistré. */
export function printDoc(d) {
  const s = settings();
  const k = docCalc(d);
  const t = DOC_TYPES[d.type];
  const order = d.orderId ? get('orders', d.orderId) : null;
  const cancelled = d.cancelled ? '<span class="stamp" style="color:#75726c">ANNULÉ</span>' : '';

  if (d.type === 'recu') {
    return print(`${header(t.title, d.ref, d.date)}
      ${clientBlock(d.clientId, d.clientLabel)}
      <table><tbody>
        <tr><th style="width:40%">Objet</th><td>${esc(d.object || 'Paiement')}</td></tr>
        ${order ? `<tr><th>Commande</th><td>${esc(order.ref)}</td></tr>` : ''}
        <tr><th>Moyen de paiement</th><td>${esc(d.method || '')}${d.reference ? ' · réf. ' + esc(d.reference) : ''}</td></tr>
        <tr><th>Montant reçu</th><td style="font-size:18px;font-weight:600">${money(k.total)}</td></tr>
        ${order ? (() => { const c = orderCalc(order); return `<tr><th>Total de la commande</th><td>${money(c.total)}</td></tr><tr><th>Total payé à ce jour</th><td>${money(c.clientPaid)}</td></tr><tr><th>Reste à payer</th><td><strong>${money(Math.max(0, c.balance))}</strong></td></tr>`; })() : ''}
        ${d.notes ? `<tr><th>Note</th><td>${esc(d.notes)}</td></tr>` : ''}
      </tbody></table>
      <p style="margin-top:16px">Reçu la somme de <strong>${esc(amountWords(k.total))}</strong>.</p>
      <div style="display:flex;justify-content:space-between;align-items:flex-end;margin-top:40px"><div>${cancelled || '<span class="stamp" style="color:#c23f1d">PAYÉ</span>'}</div><div style="text-align:right">Signature et cachet<br><br><br>${esc(s.ownerName || s.businessName)}</div></div>
      <div class="foot">${esc(s.invoiceNotes)}</div>`);
  }

  const rows = (d.items || []).map((it) => `<tr>
    <td>${esc(it.name)}${it.detail ? `<br><small>${esc(it.detail)}</small>` : ''}</td>
    <td class="right">${esc(String(num(it.qty)))}</td>
    <td class="right num">${money(it.price)}</td><td class="right num">${money(num(it.qty) * num(it.price))}</td></tr>`).join('');
  let stamp = cancelled;
  if (!stamp && d.type === 'facture') {
    stamp = k.state === 'payee' ? '<span class="stamp" style="color:#c23f1d">PAYÉ</span>'
      : k.paid > 0 ? '<span class="stamp" style="color:#c23f1d;border-style:dashed">AVANCE REÇUE</span>' : '<span class="stamp" style="color:#75726c">NON PAYÉ</span>';
  }
  const pays = d.type === 'facture' && order ? orderPayments(order.id).filter((p) => p.type === 'client') : [];
  print(`${header(t.title, d.ref, d.date)}
    <div style="display:flex;justify-content:space-between;align-items:flex-start;gap:24px">${clientBlock(d.clientId, d.clientLabel)}
      <div style="text-align:right">${order ? `Commande : <strong>${esc(order.ref)}</strong><br>` : ''}
        ${d.type === 'proforma' && d.validUntil ? `Valable jusqu'au : <strong>${fmtDate(d.validUntil)}</strong><br>` : ''}
        ${d.type === 'facture' && d.dueDate ? `Échéance : <strong>${fmtDate(d.dueDate)}</strong><br>` : ''}
        <br>${stamp}</div></div>
    <table><thead><tr><th>Désignation</th><th class="right">Qté</th><th class="right">Prix unitaire</th><th class="right">Total</th></tr></thead><tbody>${rows || '<tr><td colspan="4">—</td></tr>'}</tbody></table>
    <div class="totals">
      <div><span>Sous-total</span><span>${money(k.sub)}</span></div>
      ${num(d.shipping) ? `<div><span>Livraison</span><span>${money(d.shipping)}</span></div>` : ''}
      ${num(d.serviceFee) ? `<div><span>Frais de service</span><span>${money(d.serviceFee)}</span></div>` : ''}
      ${num(d.discount) ? `<div><span>Remise</span><span>-${money(d.discount)}</span></div>` : ''}
      <div class="grand"><span>Total</span><span>${money(k.total)}</span></div>
      ${d.type === 'facture' ? `<div><span>Déjà payé</span><span>${money(k.paid)}</span></div>
      <div style="font-weight:600"><span>Reste à payer</span><span>${money(Math.max(0, k.balance))}</span></div>` : ''}
    </div>
    <p style="margin-top:16px">Arrêté${d.type === 'proforma' ? 'e la présente facture proforma' : 'e la présente facture'} à la somme de <strong>${esc(amountWords(k.total))}</strong>.</p>
    ${pays.length ? `<h3 style="margin-top:20px">Paiements reçus</h3><table><thead><tr><th>Date</th><th>Nature</th><th>Moyen</th><th class="right">Montant</th></tr></thead><tbody>
      ${pays.map((p) => `<tr><td>${fmtDate(p.date)}</td><td>${esc(p.kind || '')}</td><td>${esc(p.method)}</td><td class="right">${money(payLocal(p))}</td></tr>`).join('')}</tbody></table>` : ''}
    ${d.type === 'proforma' ? `<p style="margin-top:16px;color:#55524d">Cette facture proforma n'est pas une facture définitive.${s.paymentTerms ? ' ' + esc(s.paymentTerms) : ''}</p>` : ''}
    ${d.notes ? `<p style="white-space:pre-wrap;margin-top:12px">${esc(d.notes)}</p>` : ''}
    <div style="display:flex;justify-content:flex-end;margin-top:32px"><div style="text-align:right">Signature et cachet<br><br><br>${esc(s.ownerName || s.businessName)}</div></div>
    <div class="foot">${esc(s.invoiceNotes)}</div>`);
}
