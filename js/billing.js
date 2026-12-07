// Formulaire des documents de facturation : facture, facture proforma, reçu.
import { $, $$, esc, num, todayISO, options, openModal, toast } from './utils.js';
import {
  db, settings, get, upsert, nextRef, money, orderCalc,
  DOC_TYPES, docLinesFromOrder, PAY_METHODS, CLIENT_PAY_KINDS,
} from './store.js';
import { openClientForm } from './forms.js';
import { printDoc } from './docs.js';

const field = (label, input, cls = '') => `<div class="field ${cls}"><label>${label}</label>${input}</div>`;
const sortedClients = () => [...db.clients].sort((a, b) => a.name.localeCompare(b.name, 'fr'));

function lineRow(it = {}) {
  return `<tr data-line>
    <td><input name="l-name" value="${esc(it.name || '')}" placeholder="Article ou prestation"></td>
    <td><input name="l-detail" value="${esc(it.detail || '')}" placeholder="Couleur, taille…"></td>
    <td style="width:84px"><input type="number" step="any" min="0" name="l-qty" value="${esc(it.qty ?? 1)}"></td>
    <td style="width:136px"><input type="number" step="any" min="0" name="l-price" value="${esc(it.price ?? '')}"></td>
    <td class="right num" data-line-total style="width:128px"></td>
    <td style="width:40px"><button type="button" class="btn ghost icon danger" data-del-line title="Retirer la ligne" aria-label="Retirer la ligne"><i class="i i-x"></i></button></td>
  </tr>`;
}

const orderOptions = (clientId, selected) => {
  const list = db.orders
    .filter((o) => !clientId || o.clientId === clientId || o.id === selected)
    .sort((a, b) => (b.date || '').localeCompare(a.date || ''))
    .map((o) => ({ id: o.id, label: `${o.ref} · ${money(orderCalc(o).total)}` }));
  return options(list, selected, { empty: 'Aucune' });
};

/**
 * Ouvre l'éditeur d'un document. `doc` peut être un document existant ou un préréglage : { type, clientId, orderId }.
 * Le numéro est attribué au premier enregistrement et ne change plus.
 */
export function openDocForm(doc = {}, { onSaved } = {}) {
  const S = settings();
  const d = {
    type: 'facture', date: todayISO(), items: [], shipping: 0, serviceFee: 0, discount: 0, notes: '',
    method: PAY_METHODS[0], ...structuredClone(doc),
  };
  if (!d.id && d.orderId && !d.items.length) Object.assign(d, docLinesFromOrder(get('orders', d.orderId)));
  if (!d.id && d.type === 'proforma' && !d.validUntil) d.validUntil = todayISO(num(S.proformaValidityDays) || 15);
  if (!d.items.length) d.items = [{ qty: 1 }];
  const linkedPay = d.paymentId ? get('payments', d.paymentId) : null;

  openModal({
    title: d.ref ? `${DOC_TYPES[d.type].label} ${esc(d.ref)}` : { facture: 'Nouvelle facture', proforma: 'Nouvelle proforma', recu: 'Nouveau reçu' }[d.type],
    size: 'lg',
    body: `<form id="f-doc" autocomplete="off">
      <div class="form-grid">
        ${field('Type', `<select name="type" ${d.ref ? 'disabled' : ''}>${options(Object.entries(DOC_TYPES).map(([id, t]) => ({ id, label: t.label })), d.type)}</select>`)}
        ${field('Numéro', `<input value="${esc(d.ref || 'Attribué à l’enregistrement')}" disabled>`)}
        ${field('Date', `<input type="date" name="date" value="${esc(d.date)}" required ${linkedPay ? 'disabled' : ''}>`)}
        <div class="field" data-for="proforma"><label>Valable jusqu’au</label><input type="date" name="validUntil" value="${esc(d.validUntil || '')}"></div>
        <div class="field" data-for="facture"><label>Échéance</label><input type="date" name="dueDate" value="${esc(d.dueDate || '')}"></div>
        ${field('Client', `<div style="display:flex;gap:8px"><select name="clientId">${options(sortedClients(), d.clientId, { empty: 'Client de passage' })}</select><button type="button" class="btn icon" data-new-client title="Nouveau client" aria-label="Nouveau client"><i class="i i-plus"></i></button></div>`, 'span-2')}
        <div class="field span-2" data-passage><label>Nom du client de passage</label><input name="clientLabel" value="${esc(d.clientLabel || '')}" placeholder="Nom et téléphone"></div>
        ${field('Commande liée', `<select name="orderId">${orderOptions(d.clientId, d.orderId)}</select>`, 'span-2')}
      </div>

      <div data-for="facture proforma">
        <div class="card-head" style="margin:8px 0 8px"><h3 style="margin:0">Lignes</h3>
          <button type="button" class="btn sm" data-import><i class="i i-package"></i>Reprendre les lignes de la commande</button></div>
        <div class="table-wrap"><table class="items-table"><thead><tr><th>Désignation</th><th>Détail</th><th class="right">Qté</th><th class="right">Prix unitaire</th><th class="right">Total</th><th></th></tr></thead>
          <tbody data-lines>${d.items.map(lineRow).join('')}</tbody></table></div>
        <div class="toolbar" style="margin:8px 0 16px"><button type="button" class="btn sm" data-add-line><i class="i i-plus"></i>Ajouter une ligne</button></div>
        <div class="form-grid">
          ${field('Livraison facturée', `<input type="number" step="any" min="0" name="shipping" value="${esc(d.shipping || '')}">`)}
          ${field('Frais de service', `<input type="number" step="any" min="0" name="serviceFee" value="${esc(d.serviceFee || '')}">`)}
          ${field('Remise', `<input type="number" step="any" min="0" name="discount" value="${esc(d.discount || '')}">`)}
          <div class="field" data-for="facture" data-manual-paid><label>Déjà payé</label><input type="number" step="any" min="0" name="paid" value="${esc(d.paid || '')}"></div>
        </div>
        <p class="hint" data-paid-hint></p>
      </div>

      <div data-for="recu">
        <div class="form-grid">
          ${field('Montant reçu', `<input type="number" step="any" min="0" name="amount" value="${esc(d.amount || '')}" ${linkedPay ? 'disabled' : ''}>`)}
          ${field('Moyen de paiement', `<select name="method" ${linkedPay ? 'disabled' : ''}>${options(PAY_METHODS, d.method)}</select>`)}
          ${field('Référence de la transaction', `<input name="reference" value="${esc(d.reference || '')}" ${linkedPay ? 'disabled' : ''}>`)}
          ${field('Objet', `<input name="object" value="${esc(d.object || '')}" placeholder="Avance sur commande, solde…">`, 'span-2')}
          <div class="field" data-for="recu-new"><label>Nature</label><select name="kind">${options(CLIENT_PAY_KINDS.filter((k) => k !== 'Remboursement'), d.kind || 'Avance')}</select></div>
        </div>
        ${linkedPay ? '<p class="hint">Ce reçu suit un paiement de la caisse : modifiez le montant depuis Paiements et caisse.</p>'
          : d.id ? '' : '<label class="inline-check" style="margin:0 0 12px"><input type="checkbox" name="toCash" checked> Enregistrer aussi cet encaissement dans la caisse</label>'}
      </div>

      ${field('Notes et conditions', `<textarea name="notes" placeholder="${d.type === 'proforma' ? esc(S.paymentTerms) : ''}">${esc(d.notes || '')}</textarea>`)}
      <div class="summary-row total"><span>Total</span><span class="num" data-total></span></div>
    </form>`,
    footer: `<button class="btn" data-close>Annuler</button><button class="btn" form="f-doc" value="save">Enregistrer</button><button class="btn primary" form="f-doc" value="print"><i class="i i-printer"></i>Enregistrer et imprimer</button>`,
    onMount: (m, close) => {
      const f = $('#f-doc', m);
      const val = (n) => f.elements[n];

      const typeNow = () => val('type').value;
      const refresh = () => {
        const t = typeNow();
        $$('[data-for]', m).forEach((x) => {
          const fors = x.dataset.for.split(' ');
          x.hidden = !(fors.includes(t) || (fors.includes('recu-new') && t === 'recu' && !d.id));
        });
        const hasOrder = !!val('orderId').value;
        $('[data-passage]', m).hidden = !!val('clientId').value;
        $('[data-import]', m).hidden = !hasOrder;
        const manual = $('[data-manual-paid]', m);
        if (t === 'facture') manual.hidden = hasOrder;
        const hint = $('[data-paid-hint]', m);
        hint.textContent = t === 'facture' && hasOrder ? `Déjà payé : suivi automatiquement depuis les paiements de la commande (${money(orderCalc(get('orders', val('orderId').value)).clientPaid)}).` : '';
        // Totaux
        let sub = 0;
        $$('[data-line]', m).forEach((tr) => {
          const tot = num(tr.querySelector('[name="l-qty"]').value) * num(tr.querySelector('[name="l-price"]').value);
          sub += tot;
          tr.querySelector('[data-line-total]').textContent = money(tot);
        });
        const total = t === 'recu' ? num(val('amount').value) : sub + num(val('shipping').value) + num(val('serviceFee').value) - num(val('discount').value);
        $('[data-total]', m).textContent = money(total);
      };

      f.addEventListener('input', refresh);
      f.addEventListener('change', (e) => {
        if (e.target.name === 'clientId') {
          const cur = val('orderId').value;
          val('orderId').innerHTML = orderOptions(e.target.value, cur && get('orders', cur)?.clientId === e.target.value ? cur : '');
        }
        if (e.target.name === 'orderId' && e.target.value) {
          const o = get('orders', e.target.value);
          if (o && !val('clientId').value) val('clientId').value = o.clientId;
          const empty = $$('[data-line]', m).every((tr) => !tr.querySelector('[name="l-name"]').value.trim());
          if (empty) importLines();
          if (typeNow() === 'recu' && !val('object').value) val('object').value = `Paiement commande ${o.ref}`;
        }
        refresh();
      });

      const importLines = () => {
        const o = get('orders', val('orderId').value);
        if (!o) return;
        const L = docLinesFromOrder(o);
        $('[data-lines]', m).innerHTML = (L.items.length ? L.items : [{ qty: 1 }]).map(lineRow).join('');
        val('shipping').value = L.shipping || '';
        val('serviceFee').value = L.serviceFee || '';
        val('discount').value = L.discount || '';
        refresh();
      };

      m.addEventListener('click', (e) => {
        if (e.target.closest('[data-add-line]')) { $('[data-lines]', m).insertAdjacentHTML('beforeend', lineRow({ qty: 1 })); refresh(); }
        if (e.target.closest('[data-del-line]')) {
          const rows = $$('[data-line]', m);
          if (rows.length > 1) e.target.closest('[data-line]').remove(); else rows[0].querySelectorAll('input').forEach((i) => { i.value = i.name === 'l-qty' ? 1 : ''; });
          refresh();
        }
        if (e.target.closest('[data-import]')) importLines();
        if (e.target.closest('[data-new-client]')) openClientForm({}, (c) => {
          val('clientId').insertAdjacentHTML('beforeend', `<option value="${c.id}">${esc(c.name)}</option>`);
          val('clientId').value = c.id;
          val('orderId').innerHTML = orderOptions(c.id, '');
          refresh();
        });
      });

      f.addEventListener('submit', (e) => {
        e.preventDefault();
        const t = typeNow();
        const out = {
          ...d, type: t,
          date: val('date').value || d.date,
          clientId: val('clientId').value,
          clientLabel: val('clientId').value ? '' : val('clientLabel').value.trim(),
          orderId: val('orderId').value,
          notes: val('notes').value.trim(),
        };
        if (!out.clientId && !out.clientLabel) { toast('Choisissez un client ou saisissez le nom du client de passage', 'error'); return; }
        if (t === 'recu') {
          Object.assign(out, { items: [], object: val('object').value.trim() });
          if (!linkedPay) {
            Object.assign(out, { amount: num(val('amount').value), method: val('method').value, reference: val('reference').value.trim() });
            if (!(out.amount > 0)) { toast('Indiquez le montant reçu', 'error'); return; }
            if (!d.id && val('toCash')?.checked) {
              const pay = upsert('payments', { type: 'client', kind: val('kind').value, orderId: out.orderId, clientId: out.clientId, amount: out.amount, currency: 'LOCAL', method: out.method, reference: out.reference, date: out.date, note: out.object });
              out.paymentId = pay.id;
            }
          }
        } else {
          out.items = $$('[data-line]', m).map((tr) => ({
            name: tr.querySelector('[name="l-name"]').value.trim(),
            detail: tr.querySelector('[name="l-detail"]').value.trim(),
            qty: num(tr.querySelector('[name="l-qty"]').value),
            price: num(tr.querySelector('[name="l-price"]').value),
          })).filter((i) => i.name);
          if (!out.items.length) { toast('Ajoutez au moins une ligne', 'error'); return; }
          Object.assign(out, {
            shipping: num(val('shipping').value), serviceFee: num(val('serviceFee').value), discount: num(val('discount').value),
            paid: t === 'facture' && !out.orderId ? num(val('paid').value) : 0,
            validUntil: t === 'proforma' ? val('validUntil').value : '',
            dueDate: t === 'facture' ? val('dueDate').value : '',
          });
        }
        if (!out.ref) out.ref = nextRef(t);
        const saved = upsert('docs', out);
        toast(`${DOC_TYPES[t].label} ${saved.ref} enregistré${t === 'recu' ? '' : 'e'}`, 'success');
        close();
        onSaved?.(saved);
        if (e.submitter?.value === 'print') printDoc(saved);
      });

      refresh();
    },
  });
}

