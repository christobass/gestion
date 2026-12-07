// Petits graphiques SVG sans dépendance externe.
import { esc, fmtNumber } from './utils.js';

const compact = (v) => {
  const a = Math.abs(v);
  if (a >= 1e9) return fmtNumber(v / 1e9, 1) + ' Md';
  if (a >= 1e6) return fmtNumber(v / 1e6, 1) + ' M';
  if (a >= 1e3) return fmtNumber(v / 1e3, 0) + ' k';
  return fmtNumber(v, 0);
};

/** Histogramme groupé. data = [{label, values:[..]}], series = [{name, color}] */
// series = [{name, color, hi}] : `hi` colore le groupe mis en avant (par défaut le dernier : le mois en cours).
export function barChart(data, series, { height = 240, format = compact, highlight = data.length - 1, hiLabel = '' } = {}) {
  const W = 640, H = height, pad = { l: 46, r: 8, t: 10, b: 26 };
  const vals = data.flatMap((d) => d.values);
  const max = Math.max(1, ...vals), min = Math.min(0, ...vals);
  const span = max - min || 1;
  const y = (v) => pad.t + (H - pad.t - pad.b) * (1 - (v - min) / span);
  const groupW = (W - pad.l - pad.r) / Math.max(1, data.length);
  const barW = Math.max(2, (groupW * 0.72) / series.length);
  let svg = '';
  for (let i = 0; i <= 4; i++) {
    const v = min + (span * i) / 4;
    svg += `<line x1="${pad.l}" x2="${W - pad.r}" y1="${y(v)}" y2="${y(v)}" style="stroke:var(--line)"/>`;
    svg += `<text x="${pad.l - 6}" y="${y(v) + 3}" text-anchor="end">${compact(v)}</text>`;
  }
  data.forEach((d, gi) => {
    const gx = pad.l + gi * groupW + groupW * 0.14;
    d.values.forEach((v, si) => {
      const top = Math.min(y(v), y(0)), h = Math.abs(y(v) - y(0));
      const fill = gi === highlight && series[si].hi ? series[si].hi : series[si].color;
      svg += `<rect x="${gx + si * barW}" y="${top}" width="${barW - 2}" height="${Math.max(h, 0.5)}" rx="2" style="fill:${fill}"><title>${esc(d.label)} — ${esc(series[si].name)} : ${esc(format(v))}</title></rect>`;
    });
    // Sur 12 mois, l'année encombre l'axe : on ne garde que le mois (l'année reste dans l'infobulle).
    const tick = data.length > 6 ? String(d.label).replace(/\s*\d{2,4}$/, '') : d.label;
    svg += `<text x="${pad.l + gi * groupW + groupW / 2}" y="${H - 8}" text-anchor="middle"${gi === highlight ? ' style="fill:var(--text)"' : ''}>${esc(tick)}</text>`;
  });
  const legend = series.map((s) => `<span><i style="background:${s.color}"></i>${esc(s.name)}</span>`).join('')
    + (hiLabel && series.some((s) => s.hi) ? `<span><i style="background:${series[series.length - 1].hi}"></i>${esc(hiLabel)}</span>` : '');
  return `<div class="chart"><svg viewBox="0 0 ${W} ${H}" role="img">${svg}</svg><div class="legend">${legend}</div></div>`;
}

/** Anneau. data = [{label, value, color}] */
export function donutChart(data, { size = 180, center = '' } = {}) {
  const total = data.reduce((s, d) => s + d.value, 0);
  const r = 70, c = 2 * Math.PI * r;
  let offset = 0, arcs = '';
  if (!total) arcs = `<circle r="${r}" cx="90" cy="90" fill="none" stroke="currentColor" opacity=".1" stroke-width="24"/>`;
  for (const d of data) {
    if (!d.value) continue;
    const len = (d.value / total) * c;
    arcs += `<circle r="${r}" cx="90" cy="90" fill="none" stroke="${d.color}" stroke-width="24" stroke-dasharray="${len} ${c - len}" stroke-dashoffset="${-offset}" transform="rotate(-90 90 90)"><title>${esc(d.label)} : ${d.value}</title></circle>`;
    offset += len;
  }
  const legend = data.filter((d) => d.value).map((d) => `<span><i style="background:${d.color}"></i>${esc(d.label)} (${d.value})</span>`).join('');
  return `<div class="chart" style="display:flex;gap:16px;align-items:center;flex-wrap:wrap">
    <svg viewBox="0 0 180 180" style="width:${size}px;flex:0 0 auto">${arcs}
      <text x="90" y="88" text-anchor="middle" style="font-size:22px;font-weight:500;fill:var(--text)">${esc(center || total)}</text>
      <text x="90" y="106" text-anchor="middle">total</text></svg>
    <div class="legend" style="flex-direction:column;gap:6px">${legend || '<span class="muted">Aucune donnée</span>'}</div></div>`;
}

/** Classement à barres fines. data = [{label, value, color?}] ; le premier rang porte l'accent si lead. */
export function hBars(data, { format = compact, lead = true } = {}) {
  if (!data.length) return '<p class="empty">Aucune donnée</p>';
  const max = Math.max(...data.map((d) => d.value), 1);
  return data.map((d, i) => `
    <div class="rank">
      <div class="row"><span>${d.color ? `<span class="dot" style="background:${d.color}"></span>` : ''}${esc(d.label)}</span><span class="num">${esc(format(d.value))}</span></div>
      <div class="bar"><span class="${lead && i === 0 ? 'lead' : ''}" style="width:${Math.max(2, (d.value / max) * 100)}%"></span></div>
    </div>`).join('');
}
