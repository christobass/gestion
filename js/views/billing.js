// Factures et reçus : registre des factures, factures proforma et reçus émis.
import { $, esc, sum, fmtDate, normalize, confirmDialog, toast, download, toCSV } from '../utils.js';
import { db, get, upsert, remove, money, clientName, DOC_TYPES, DOC_STATES, docCalc, docStamp, convertProforma } from '../store.js';
import { printDoc } from '../docs.js';
import { openDocForm } from '../billing.js';

const state = { type: '', q: '', from: '', to: '', status: '' };
const who = (d) => (d.clientId ? clientName(d.clientId) : d.clientLabel || '—');

function filtered() {
  const q = normalize(state.q);
  return db.docs
    .filter((d) => !state.type || d.type === state.type)
    .filter((d) => !state.from || d.date >= state.from)
    .filter((d) => !state.to || d.date <= state.to)
    .filter((d) => !state.status || docCalc(d).state === state.status)
    .filter((d) => !q || normalize(`${d.ref} ${who(d)} ${d.orderId ? get('orders', d.orderId)?.ref || '' : ''} ${(d.items || []).map((i) => i.name).join(' ')} ${d.object || ''}`).includes(q))
    .sort((a, b) => (b.date + b.ref).localeCompare(a.date + a.ref));
}

export function render(el, route) {
  if (route.query.get('type') !== null) state.type = route.query.get('type') || '';
  const live = db.docs.filter((d) => !d.cancelled);
  const invoices = live.filter((d) => d.type === 'facture');
  const pendingPf = live.filter((d) => d.type === 'proforma' && docCalc(d).state === 'valide');
  const receipts = live.filter((d) => d.type === 'recu');
  const tab = (id, label, n) => `<button type="button" class="${state.type === id ? 'active' : ''}" data-tab="${id}">${label} <span class="muted mono">${n}</span></button>`;
  const statesFor = state.type === 'proforma' ? ['valide', 'expiree', 'convertie', 'annule']
    : state.type === 'recu' ? ['recu', 'annule'] : state.type === 'facture' ? ['payee', 'partielle', 'impayee', 'annule'] : Object.keys(DOC_STATES);

  el.innerHTML = `
  <div class="page-head"><h1>Factures et reçus</h1>
    <div class="actions">
      <button class="btn" data-export><i class="i i-download"></i>Export CSV</button>
      <button class="btn" data-new="recu"><i class="i i-plus"></i>Reçu</button>
      <button class="btn" data-new="proforma"><i class="i i-plus"></i>Proforma</button>
      <button class="btn primary" data-new="facture"><i class="i i-plus"></i>Facture</button>
    </div></div>

  <div class="kpis">
    <div class="card kpi"><div class="label">Facturé</div><div class="value">${money(sum(invoices, (d) => docCalc(d).total))}</div><div class="sub">${invoices.length} facture${invoices.length > 1 ? 's' : ''}</div></div>
    <div class="card kpi"><div class="label">Reste dû sur les factures</div><div class="value">${money(sum(invoices, (d) => Math.max(0, docCalc(d).balance)))}</div><div class="sub">${invoices.filter((d) => docCalc(d).balance > 0.5).length} non soldée${invoices.filter((d) => docCalc(d).balance > 0.5).length > 1 ? 's' : ''}</div></div>
    <div class="card kpi"><div class="label">Proformas en attente</div><div class="value">${money(sum(pendingPf, (d) => docCalc(d).total))}</div><div class="sub">${pendingPf.length} encore valable${pendingPf.length > 1 ? 's' : ''}</div></div>
    <div class="card kpi"><div class="label">Reçus émis</div><div class="value">${money(sum(receipts, (d) => docCalc(d).total))}</div><div class="sub">${receipts.length} reçu${receipts.length > 1 ? 's' : ''}</div></div>
  </div>

  <div class="card">
    <div class="tabs">${tab('', 'Tous', live.length)}${tab('facture', 'Factures', invoices.length)}${tab('proforma', 'Proformas', live.filter((d) => d.type === 'proforma').length)}${tab('recu', 'Reçus', receipts.length)}</div>
    <div class="toolbar">
      <input class="grow" type="search" name="q" placeholder="Numéro, client, commande, article" value="${esc(state.q)}">
      <select name="status" style="width:auto">${['', ...statesFor].map((s) => `<option value="${s}" ${s === state.status ? 'selected' : ''}>${s ? DOC_STATES[s].label : 'Tous les états'}</option>`).join('')}</select>
      <input type="date" name="from" value="${state.from}" style="width:auto" aria-label="Du">
      <input type="date" name="to" value="${state.to}" style="width:auto" aria-label="Au">
    </div>
    <div id="doc-list"></div>
  </div>`;

  const list = () => {
    const rows = filtered();
    $('#doc-list', el).innerHTML = rows.length ? `<div class="table-wrap"><table>
      <thead><tr><th>Numéro</th><th>Type</th><th>Date</th><th>Client</th><th class="hide-sm">Commande</th><th class="right">Montant</th><th class="right hide-sm">Reste dû</th><th>État</th><th></th></tr></thead>
      <tbody>${rows.map((d) => {
        const k = docCalc(d);
        const order = d.orderId ? get('orders', d.orderId) : null;
        return `<tr class="clickable" data-id="${d.id}">
          <td class="ref">${esc(d.ref)}</td><td>${DOC_TYPES[d.type].label}</td><td class="nowrap">${fmtDate(d.date)}</td>
          <td class="nowrap">${esc(who(d))}</td>
          <td class="hide-sm">${order ? `<a href="#/orders/${order.id}" data-stop>${esc(order.ref)}</a>` : '<span class="muted">—</span>'}</td>
          <td class="right num">${money(k.total)}</td>
          <td class="right num hide-sm ${d.type === 'facture' && k.balance > 0.5 && !d.cancelled ? 'warn' : 'muted'}">${d.type === 'facture' && !d.cancelled ? money(Math.max(0, k.balance)) : '—'}</td>
          <td>${docStamp(d)}</td>
          <td class="right nowrap">
            <button class="btn ghost sm icon" data-print="${d.id}" title="Imprimer ou PDF" aria-label="Imprimer ou PDF"><i class="i i-printer"></i></button>
            ${d.type === 'proforma' && !d.convertedTo && !d.cancelled ? `<button class="btn ghost sm" data-convert="${d.id}" title="Transformer en facture">En facture</button>` : ''}
            <button class="btn ghost sm icon danger" data-del="${d.id}" title="${d.cancelled ? 'Supprimer' : 'Annuler'}" aria-label="${d.cancelled ? 'Supprimer' : 'Annuler'}"><i class="i i-${d.cancelled ? 'trash' : 'x'}"></i></button>
          </td></tr>`;
      }).join('')}</tbody>
      <tfoot><tr><td colspan="5">${rows.length} document${rows.length > 1 ? 's' : ''}</td><td class="right num">${money(sum(rows.filter((d) => !d.cancelled), (d) => docCalc(d).total))}</td><td class="hide-sm"></td><td colspan="2"></td></tr></tfoot>
    </table></div>`
      : `<div class="empty">${db.docs.length ? 'Aucun document ne correspond aux filtres' : 'Aucun document pour l’instant. Créez une facture, une proforma ou un reçu, ou imprimez-en un depuis une commande.'}</div>`;
  };
  list();

  el.oninput = (e) => {
    if (['q', 'from', 'to', 'status'].includes(e.target.name)) { state[e.target.name] = e.target.value; list(); }
  };
  el.onclick = async (e) => {
    const b = e.target.closest('button, a, tr[data-id]');
    if (!b) return;
    if (b.dataset.stop !== undefined) return;
    if (b.dataset.tab !== undefined) { state.type = b.dataset.tab; state.status = ''; return render(el, { query: new URLSearchParams() }); }
    if (b.dataset.new) return openDocForm({ type: b.dataset.new });
    if (b.dataset.export) return exportCSV();
    if (b.dataset.print) return printDoc(get('docs', b.dataset.print));
    if (b.dataset.convert) {
      const inv = convertProforma(get('docs', b.dataset.convert));
      toast(`Facture ${inv.ref} créée depuis la proforma`, 'success');
      return openDocForm(inv);
    }
    if (b.dataset.del) {
      const d = get('docs', b.dataset.del);
      if (!d.cancelled) {
        if (await confirmDialog(`Annuler ${DOC_TYPES[d.type].label.toLowerCase()} ${esc(d.ref)} ? Le document reste dans le registre avec la mention « Annulé », et son numéro n’est pas réutilisé.`, { okLabel: 'Annuler le document' })) {
          upsert('docs', { ...d, cancelled: true });
          toast(`${d.ref} annulé`);
        }
      } else if (await confirmDialog(`Supprimer définitivement ${esc(d.ref)} ? Cette action ne peut pas être annulée.`, { okLabel: 'Supprimer' })) {
        remove('docs', d.id);
        toast(`${d.ref} supprimé`);
      }
      return;
    }
    if (b.dataset.id) return openDocForm(get('docs', b.dataset.id));
  };
}

function exportCSV() {
  const rows = filtered().map((d) => {
    const k = docCalc(d);
    return {
      Numéro: d.ref, Type: DOC_TYPES[d.type].label, Date: d.date, Client: who(d),
      Commande: d.orderId ? get('orders', d.orderId)?.ref || '' : '',
      Montant: k.total, 'Déjà payé': d.type === 'facture' ? k.paid : '', 'Reste dû': d.type === 'facture' ? Math.max(0, k.balance) : '',
      État: DOC_STATES[k.state].label,
    };
  });
  download(`factures-recus-${new Date().toISOString().slice(0, 10)}.csv`, toCSV(rows), 'text/csv;charset=utf-8');
}
