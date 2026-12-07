// Calculateur de prix de revient / prix de vente et convertisseur de devises.
import { $, esc, num, round, options, toast } from '../utils.js';
import { settings, money, cny, SHIP_MODES, updateSettings } from '../store.js';
import { roundPrice } from '../forms.js';

const saved = { priceCNY: 50, qty: 1, weightKg: 0.5, cbm: 0, mode: 'air', chinaShipCNY: 0, localCost: 0, feePct: 0, margin: null, extra: 0 };

export function render(el) {
  const s = settings();
  if (saved.margin === null) saved.margin = s.defaultMargin;
  el.innerHTML = `
  <div class="page-head"><h1>Calculateur de prix</h1></div>
  <div class="grid grid-2">
    <div class="card"><h3>Produit</h3><form id="calc" class="form-grid">
      <div class="field"><label>Prix unitaire (¥)</label><input type="number" step="any" name="priceCNY" value="${saved.priceCNY}"></div>
      <div class="field"><label>Quantité</label><input type="number" step="any" name="qty" value="${saved.qty}"></div>
      <div class="field"><label>Poids unitaire (kg)</label><input type="number" step="any" name="weightKg" value="${saved.weightKg}"></div>
      <div class="field"><label>Volume total (m³)</label><input type="number" step="any" name="cbm" value="${saved.cbm}"></div>
      <div class="field"><label>Mode de transport</label><select name="mode">${options(SHIP_MODES, saved.mode)}</select></div>
      <div class="field"><label>Frais de port en Chine (¥ total)</label><input type="number" step="any" name="chinaShipCNY" value="${saved.chinaShipCNY}"></div>
      <div class="field"><label>Livraison locale (total)</label><input type="number" step="any" name="localCost" value="${saved.localCost}"></div>
      <div class="field"><label>Autres frais (douane… total)</label><input type="number" step="any" name="extra" value="${saved.extra}"></div>
      <div class="field"><label>Frais de transfert / paiement (%)</label><input type="number" step="any" name="feePct" value="${saved.feePct}"></div>
      <div class="field"><label>Marge souhaitée (%)</label><input type="number" step="any" name="margin" value="${saved.margin}"></div>
      <div class="field"><label>Taux 1 ¥ = ? ${esc(s.currencySymbol)}</label><input type="number" step="any" name="rate" value="${s.rateCNY}"></div>
    </form>
    <p class="hint">Tarifs transport utilisés (modifiables dans Paramètres) : aérien ${money(s.airRatePerKg)}/kg · express ${money(s.expressRatePerKg)}/kg · maritime ${money(s.seaRatePerCbm)}/m³.</p></div>
    <div class="card"><h3>Résultat</h3><div id="calc-out"></div></div>
  </div>
  <div class="card" style="margin-top:16px"><h3>Convertisseur rapide</h3>
    <div class="form-grid" id="conv">
      <div class="field"><label>Yuan (¥ CNY)</label><input type="number" step="any" data-cur="CNY" value="100"></div>
      <div class="field"><label>${esc(s.currency)} (${esc(s.currencySymbol)})</label><input type="number" step="any" data-cur="LOCAL"></div>
      <div class="field"><label>Dollar (USD)</label><input type="number" step="any" data-cur="USD"></div>
    </div>
    <p class="hint">Taux actuels : 1 ¥ = ${s.rateCNY} ${esc(s.currencySymbol)} · 1 $ = ${s.rateUSD} ${esc(s.currencySymbol)}.
      <button class="btn sm" data-rates><i class="i i-refresh"></i>Mettre à jour les taux en ligne</button></p></div>`;

  const f = $('#calc', el);
  const out = $('#calc-out', el);
  const compute = () => {
    const v = Object.fromEntries([...f.elements].filter((x) => x.name).map((x) => [x.name, x.type === 'number' ? num(x.value) : x.value]));
    Object.assign(saved, v);
    const qty = Math.max(1, v.qty);
    const goodsCNY = v.priceCNY * qty + v.chinaShipCNY;
    const goods = goodsCNY * v.rate * (1 + v.feePct / 100);
    const w = v.weightKg * qty;
    const intl = v.mode === 'air' ? w * s.airRatePerKg : v.mode === 'express' ? w * s.expressRatePerKg : v.mode === 'sea' ? v.cbm * s.seaRatePerCbm : 0;
    const cost = goods + intl + v.localCost + v.extra;
    const unitCost = cost / qty;
    const unitSale = roundPrice(unitCost * (1 + v.margin / 100));
    const total = unitSale * qty;
    const profit = total - cost;
    out.innerHTML = `
      <div class="summary-row"><span>Marchandises</span><span class="num">${cny(goodsCNY)} → ${money(goods)}</span></div>
      <div class="summary-row"><span>Transport international (${round(w, 2)} kg)</span><span class="num">${money(intl)}</span></div>
      <div class="summary-row"><span>Livraison locale + autres</span><span class="num">${money(v.localCost + v.extra)}</span></div>
      <div class="summary-row total"><span>Coût de revient total</span><span class="num">${money(cost)}</span></div>
      <div class="summary-row"><span>Coût de revient unitaire</span><strong class="num">${money(unitCost)}</strong></div>
      <div class="card" style="margin-top:12px;background:var(--primary-soft);border-color:transparent">
        <div class="muted">Prix de vente conseillé (unitaire, arrondi)</div>
        <div style="font-size:32px;line-height:1;font-weight:500;margin:8px 0" class="num">${money(unitSale)}</div>
        <div>Total ${qty} pièce(s) : <strong class="num">${money(total)}</strong> · Bénéfice : <strong class="num pos">${money(profit)}</strong> (${total ? round((profit / total) * 100, 1) : 0} % du prix)</div>
        <div class="muted" style="margin-top:6px">Avance de 50 % à demander : <strong>${money(Math.round(total / 2))}</strong></div>
      </div>`;
  };
  f.addEventListener('input', compute);
  compute();

  const conv = $('#conv', el);
  const r = { CNY: s.rateCNY, USD: s.rateUSD, LOCAL: 1 };
  const convert = (src) => {
    const local = num(src.value) * r[src.dataset.cur];
    conv.querySelectorAll('input').forEach((i) => { if (i !== src) i.value = round(local / r[i.dataset.cur], i.dataset.cur === 'LOCAL' ? s.decimals : 2); });
  };
  conv.addEventListener('input', (e) => convert(e.target));
  convert(conv.querySelector('[data-cur=CNY]'));

  el.querySelector('[data-rates]').onclick = () => updateRates();
}

/** Récupère les taux du jour (API publique gratuite open.er-api.com). */
export async function updateRates() {
  const s = settings();
  try {
    const res = await fetch(`https://open.er-api.com/v6/latest/${encodeURIComponent(s.currency)}`);
    const data = await res.json();
    if (data.result !== 'success') throw new Error('réponse invalide');
    const cnyRate = 1 / data.rates.CNY, usdRate = 1 / data.rates.USD;
    const dec = s.decimals > 0 ? 4 : 2;
    updateSettings({ rateCNY: round(cnyRate, dec), rateUSD: round(usdRate, dec) });
    toast(`Taux mis à jour : 1 ¥ = ${round(cnyRate, dec)} · 1 $ = ${round(usdRate, dec)} ${s.currencySymbol}`, 'success');
  } catch (e) {
    toast('Impossible de récupérer les taux (connexion ?). Saisissez-les dans Paramètres.', 'error');
  }
}

