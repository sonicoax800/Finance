// Small hand-built SVG charts with a hover/touch tooltip. Colours come from CSS variables.

const NS = 'http://www.w3.org/2000/svg';
const gbp0 = new Intl.NumberFormat('en-GB', { style: 'currency', currency: 'GBP', maximumFractionDigits: 0 });
const gbp2 = new Intl.NumberFormat('en-GB', { style: 'currency', currency: 'GBP' });
export const money = (p) => gbp2.format(p / 100);
const syms = {};
export function symbol(cur = 'GBP') {
  return (syms[cur] ||= new Intl.NumberFormat('en-GB', { style: 'currency', currency: cur }).formatToParts(0).find((x) => x.type === 'currency').value);
}
export function compact(p, cur = 'GBP') {
  const v = p / 100, a = Math.abs(v), s = symbol(cur), sign = v < 0 ? '-' : '';
  if (a >= 1e6) return sign + s + (a / 1e6).toFixed(a >= 1e7 ? 0 : 1).replace(/\.0$/, '') + 'm';
  if (a >= 1e3) return sign + s + (a / 1e3).toFixed(a >= 1e4 ? 0 : 1).replace(/\.0$/, '') + 'k';
  return sign + s + Math.round(a).toLocaleString('en-GB');
}
const MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
export const monthLabel = (k, withYear = true) => MON[+k.slice(5, 7) - 1] + (withYear ? ' ' + k.slice(0, 4) : '');

function niceTicks(min, max, n = 4) {
  if (min === max) { max = min + 100; }
  const span = max - min;
  const step0 = span / n;
  const mag = 10 ** Math.floor(Math.log10(step0));
  const step = [1, 2, 2.5, 5, 10].map((m) => m * mag).find((s) => span / s <= n) || 10 * mag;
  const lo = Math.floor(min / step) * step, hi = Math.ceil(max / step) * step;
  const ticks = [];
  for (let v = lo; v <= hi + step / 2; v += step) ticks.push(Math.round(v));
  return ticks;
}

function el(tag, attrs = {}, parent) {
  const e = document.createElementNS(NS, tag);
  for (const [k, v] of Object.entries(attrs)) e.setAttribute(k, v);
  if (parent) parent.appendChild(e);
  return e;
}

function tooltip(host) {
  let t = host.querySelector('.tip');
  if (!t) { t = document.createElement('div'); t.className = 'tip'; t.setAttribute('role', 'status'); host.appendChild(t); }
  return {
    show(html, x, y) {
      t.innerHTML = html; t.style.opacity = 1;
      const w = t.offsetWidth, hw = host.clientWidth;
      t.style.left = Math.max(0, Math.min(hw - w, x - w / 2)) + 'px';
      t.style.top = Math.max(0, y - t.offsetHeight - 10) + 'px';
    },
    hide() { t.style.opacity = 0; },
  };
}

function frame(host, height) {
  host.innerHTML = '';
  host.style.position = 'relative';
  const W = Math.max(260, host.clientWidth), H = height;
  const svg = el('svg', { width: W, height: H, viewBox: `0 0 ${W} ${H}`, class: 'chart' });
  host.appendChild(svg);
  return { svg, W, H };
}

// Single-series line over time. points: [{label, value}]
export function lineChart(host, points, { color = 'var(--series-line)', height = 210, labelEvery } = {}) {
  const { svg, W, H } = frame(host, height);
  if (points.length < 2) { host.innerHTML = '<p class="chart-empty">Not enough history yet.</p>'; return; }
  const pad = { l: 52, r: 12, t: 14, b: 26 };
  const vals = points.map((p) => p.value);
  const ticks = niceTicks(Math.min(0, ...vals), Math.max(...vals));
  const y0 = ticks[0], y1 = ticks[ticks.length - 1];
  const X = (i) => pad.l + (i / (points.length - 1)) * (W - pad.l - pad.r);
  const Y = (v) => pad.t + (1 - (v - y0) / (y1 - y0 || 1)) * (H - pad.t - pad.b);
  for (const t of ticks) {
    el('line', { x1: pad.l, x2: W - pad.r, y1: Y(t), y2: Y(t), class: t === 0 ? 'axis zero' : 'grid' }, svg);
    el('text', { x: pad.l - 8, y: Y(t) + 4, 'text-anchor': 'end', class: 'tick' }, svg).textContent = compact(t);
  }
  const every = labelEvery || Math.ceil(points.length / Math.max(2, Math.floor((W - pad.l) / 70)));
  points.forEach((p, i) => {
    if ((points.length - 1 - i) % every) return;
    el('text', { x: X(i), y: H - 6, 'text-anchor': 'middle', class: 'tick' }, svg).textContent = p.label;
  });
  const d = points.map((p, i) => `${i ? 'L' : 'M'}${X(i).toFixed(1)},${Y(p.value).toFixed(1)}`).join('');
  el('path', { d: `${d}L${X(points.length - 1)},${Y(Math.max(y0, 0))}L${X(0)},${Y(Math.max(y0, 0))}Z`, fill: color, 'fill-opacity': 0.08 }, svg);
  el('path', { d, fill: 'none', stroke: color, 'stroke-width': 2, 'stroke-linejoin': 'round', 'stroke-linecap': 'round' }, svg);
  const last = points.length - 1;
  el('circle', { cx: X(last), cy: Y(points[last].value), r: 4, fill: color, stroke: 'var(--card)', 'stroke-width': 2 }, svg);
  const cross = el('line', { y1: pad.t, y2: H - pad.b, class: 'cross', opacity: 0 }, svg);
  const dot = el('circle', { r: 5, fill: color, stroke: 'var(--card)', 'stroke-width': 2, opacity: 0 }, svg);
  const tip = tooltip(host);
  const move = (e) => {
    const r = svg.getBoundingClientRect();
    const x = e.clientX - r.left;
    const i = Math.max(0, Math.min(last, Math.round(((x - pad.l) / (W - pad.l - pad.r)) * last)));
    const p = points[i];
    cross.setAttribute('x1', X(i)); cross.setAttribute('x2', X(i)); cross.setAttribute('opacity', 1);
    dot.setAttribute('cx', X(i)); dot.setAttribute('cy', Y(p.value)); dot.setAttribute('opacity', 1);
    tip.show(`<span>${p.tip || p.label}</span><b>${money(p.value)}</b>`, X(i), Y(p.value));
  };
  const leave = () => { cross.setAttribute('opacity', 0); dot.setAttribute('opacity', 0); tip.hide(); };
  const hit = el('rect', { x: pad.l, y: 0, width: W - pad.l - pad.r, height: H, fill: 'transparent' }, svg);
  hit.addEventListener('pointermove', move); hit.addEventListener('pointerdown', move); hit.addEventListener('pointerleave', leave);
}

// Two series side by side per month (money in vs out).
export function pairedBars(host, rows, { names = ['In', 'Out'], colors = ['var(--series-in)', 'var(--series-out)'], height = 220 } = {}) {
  const { svg, W, H } = frame(host, height);
  if (!rows.length) { host.innerHTML = '<p class="chart-empty">No transactions in this period.</p>'; return; }
  const pad = { l: 48, r: 8, t: 10, b: 26 };
  const max = Math.max(1, ...rows.flatMap((r) => [r.a, r.b]));
  const ticks = niceTicks(0, max);
  const y1 = ticks[ticks.length - 1];
  const Y = (v) => pad.t + (1 - v / y1) * (H - pad.t - pad.b);
  for (const t of ticks) {
    el('line', { x1: pad.l, x2: W - pad.r, y1: Y(t), y2: Y(t), class: t === 0 ? 'axis' : 'grid' }, svg);
    el('text', { x: pad.l - 8, y: Y(t) + 4, 'text-anchor': 'end', class: 'tick' }, svg).textContent = compact(t);
  }
  const slot = (W - pad.l - pad.r) / rows.length;
  const bw = Math.max(3, Math.min(16, (slot - 6) / 2 - 1));
  const every = Math.ceil(rows.length / Math.max(2, Math.floor((W - pad.l) / 44)));
  const bar = (x, v, c) => {
    const h = Math.max(0, Y(0) - Y(v));
    if (h < 0.5) return;
    const r = Math.min(4, bw / 2, h);
    const y = Y(v);
    el('path', { d: `M${x},${Y(0)}V${y + r}Q${x},${y} ${x + r},${y}H${x + bw - r}Q${x + bw},${y} ${x + bw},${y + r}V${Y(0)}Z`, fill: c }, svg);
  };
  rows.forEach((r, i) => {
    const cx = pad.l + slot * i + slot / 2;
    bar(cx - bw - 1, r.a, colors[0]);
    bar(cx + 1, r.b, colors[1]);
    if (!((rows.length - 1 - i) % every)) el('text', { x: cx, y: H - 6, 'text-anchor': 'middle', class: 'tick' }, svg).textContent = r.label;
  });
  const band = el('rect', { y: pad.t, height: H - pad.t - pad.b, width: slot, class: 'band', opacity: 0 }, svg);
  svg.insertBefore(band, svg.firstChild);
  const tip = tooltip(host);
  const move = (e) => {
    const rect = svg.getBoundingClientRect();
    const i = Math.max(0, Math.min(rows.length - 1, Math.floor((e.clientX - rect.left - pad.l) / slot)));
    const r = rows[i];
    band.setAttribute('x', pad.l + slot * i); band.setAttribute('opacity', 1);
    const net = r.a - r.b;
    tip.show(`<span>${r.tip || r.label}</span>
      <div class="tip-row"><i style="background:${colors[0]}"></i>${names[0]} <b>${money(r.a)}</b></div>
      <div class="tip-row"><i style="background:${colors[1]}"></i>${names[1]} <b>${money(r.b)}</b></div>
      <div class="tip-row net">Net <b>${money(net)}</b></div>`, pad.l + slot * i + slot / 2, Y(Math.max(r.a, r.b)));
  };
  const hit = el('rect', { x: pad.l, y: 0, width: W - pad.l - pad.r, height: H, fill: 'transparent' }, svg);
  hit.addEventListener('pointermove', move); hit.addEventListener('pointerdown', move);
  hit.addEventListener('pointerleave', () => { band.setAttribute('opacity', 0); tip.hide(); });
}

// Sparkline for the hero (no axes).
export function sparkline(host, values, { color = 'currentColor', height = 44 } = {}) {
  host.innerHTML = '';
  if (values.length < 2) return;
  const W = Math.max(120, host.clientWidth), H = height;
  const svg = el('svg', { width: W, height: H, viewBox: `0 0 ${W} ${H}`, 'aria-hidden': 'true' });
  host.appendChild(svg);
  const min = Math.min(...values), max = Math.max(...values);
  const X = (i) => 2 + (i / (values.length - 1)) * (W - 8);
  const Y = (v) => 4 + (1 - (v - min) / (max - min || 1)) * (H - 8);
  el('path', { d: values.map((v, i) => `${i ? 'L' : 'M'}${X(i).toFixed(1)},${Y(v).toFixed(1)}`).join(''), fill: 'none', stroke: color, 'stroke-width': 2, 'stroke-linecap': 'round', 'stroke-linejoin': 'round' }, svg);
  el('circle', { cx: X(values.length - 1), cy: Y(values[values.length - 1]), r: 3.5, fill: color }, svg);
}

// Single-series bars by month (category drill-down).
export function bars(host, rows, { color = 'var(--series-line)', height = 180 } = {}) {
  const { svg, W, H } = frame(host, height);
  if (!rows.length || rows.every((r) => !r.value)) { host.innerHTML = '<p class="chart-empty">Nothing in this period.</p>'; return; }
  const pad = { l: 48, r: 8, t: 10, b: 26 };
  const ticks = niceTicks(0, Math.max(1, ...rows.map((r) => r.value)));
  const y1 = ticks[ticks.length - 1];
  const Y = (v) => pad.t + (1 - v / y1) * (H - pad.t - pad.b);
  for (const t of ticks) {
    el('line', { x1: pad.l, x2: W - pad.r, y1: Y(t), y2: Y(t), class: t === 0 ? 'axis' : 'grid' }, svg);
    el('text', { x: pad.l - 8, y: Y(t) + 4, 'text-anchor': 'end', class: 'tick' }, svg).textContent = compact(t);
  }
  const slot = (W - pad.l - pad.r) / rows.length;
  const bw = Math.max(4, Math.min(26, slot - 4));
  const every = Math.ceil(rows.length / Math.max(2, Math.floor((W - pad.l) / 44)));
  rows.forEach((r, i) => {
    const cx = pad.l + slot * i + slot / 2, x = cx - bw / 2, h = Y(0) - Y(r.value);
    if (h >= 0.5) { const rr = Math.min(4, bw / 2, h), y = Y(r.value); el('path', { d: `M${x},${Y(0)}V${y + rr}Q${x},${y} ${x + rr},${y}H${x + bw - rr}Q${x + bw},${y} ${x + bw},${y + rr}V${Y(0)}Z`, fill: color }, svg); }
    if (!((rows.length - 1 - i) % every)) el('text', { x: cx, y: H - 6, 'text-anchor': 'middle', class: 'tick' }, svg).textContent = r.label;
  });
  const band = el('rect', { y: pad.t, height: H - pad.t - pad.b, width: slot, class: 'band', opacity: 0 }, svg);
  svg.insertBefore(band, svg.firstChild);
  const tip = tooltip(host);
  const move = (e) => {
    const rect = svg.getBoundingClientRect();
    const i = Math.max(0, Math.min(rows.length - 1, Math.floor((e.clientX - rect.left - pad.l) / slot)));
    band.setAttribute('x', pad.l + slot * i); band.setAttribute('opacity', 1);
    tip.show(`<span>${rows[i].tip || rows[i].label}</span><b>${money(rows[i].value)}</b>`, pad.l + slot * i + slot / 2, Y(rows[i].value));
  };
  const hit = el('rect', { x: pad.l, y: 0, width: W - pad.l - pad.r, height: H, fill: 'transparent' }, svg);
  hit.addEventListener('pointermove', move); hit.addEventListener('pointerdown', move);
  hit.addEventListener('pointerleave', () => { band.setAttribute('opacity', 0); tip.hide(); });
}

// Several lines over the same months (e.g. value and money paid in). series: [{name, color, values: []}], labels: []
export function multiLine(host, labels, series, { height = 210, tips, totalTip } = {}) {
  const { svg, W, H } = frame(host, height);
  if (labels.length < 2) { host.innerHTML = '<p class="chart-empty">Not enough history yet.</p>'; return; }
  const pad = { l: 52, r: 12, t: 14, b: 26 };
  const all = series.flatMap((s) => s.values).filter((v) => v != null);
  const ticks = niceTicks(Math.min(0, ...all), Math.max(...all));
  const y0 = ticks[0], y1 = ticks[ticks.length - 1];
  const n = labels.length;
  const X = (i) => pad.l + (i / (n - 1)) * (W - pad.l - pad.r);
  const Y = (v) => pad.t + (1 - (v - y0) / (y1 - y0 || 1)) * (H - pad.t - pad.b);
  for (const t of ticks) {
    el('line', { x1: pad.l, x2: W - pad.r, y1: Y(t), y2: Y(t), class: t === 0 ? 'axis zero' : 'grid' }, svg);
    el('text', { x: pad.l - 8, y: Y(t) + 4, 'text-anchor': 'end', class: 'tick' }, svg).textContent = compact(t);
  }
  const every = Math.ceil(n / Math.max(2, Math.floor((W - pad.l) / 70)));
  labels.forEach((l, i) => { if (!((n - 1 - i) % every)) el('text', { x: X(i), y: H - 6, 'text-anchor': 'middle', class: 'tick' }, svg).textContent = l; });
  for (const s of series) {
    // a gap (null) starts a new line, e.g. before a pension's first valuation
    let pen = 'M';
    const d = s.values.map((v, i) => { if (v == null) { pen = 'M'; return ''; } const seg = `${pen}${X(i).toFixed(1)},${Y(v).toFixed(1)}`; pen = 'L'; return seg; }).join('');
    el('path', { d, fill: 'none', stroke: s.color, 'stroke-width': 2, 'stroke-linejoin': 'round', 'stroke-linecap': 'round', 'stroke-dasharray': s.dashed ? '5 4' : 'none' }, svg);
  }
  const cross = el('line', { y1: pad.t, y2: H - pad.b, class: 'cross', opacity: 0 }, svg);
  const dots = series.map((s) => el('circle', { r: 4.5, fill: s.color, stroke: 'var(--card)', 'stroke-width': 2, opacity: 0 }, svg));
  const tip = tooltip(host);
  const move = (e) => {
    const r = svg.getBoundingClientRect();
    const i = Math.max(0, Math.min(n - 1, Math.round(((e.clientX - r.left - pad.l) / (W - pad.l - pad.r)) * (n - 1))));
    cross.setAttribute('x1', X(i)); cross.setAttribute('x2', X(i)); cross.setAttribute('opacity', 1);
    series.forEach((s, k) => { const v = s.values[i]; dots[k].setAttribute('cx', X(i)); if (v != null) dots[k].setAttribute('cy', Y(v)); dots[k].setAttribute('opacity', v == null ? 0 : 1); });
    const shown = series.filter((s) => s.values[i] != null);
    tip.show(`<span>${(tips && tips[i]) || labels[i]}</span>${shown.map((s) => `<div class="tip-row"><i style="background:${s.color}"></i>${s.name} <b>${money(s.values[i])}</b></div>`).join('')}${totalTip && shown.length > 1 ? `<div class="tip-row tip-total">Total <b>${money(shown.reduce((a, s) => a + s.values[i], 0))}</b></div>` : ''}`, X(i), Math.min(...shown.map((s) => Y(s.values[i])), H - pad.b));
  };
  const leave = () => { cross.setAttribute('opacity', 0); dots.forEach((d) => d.setAttribute('opacity', 0)); tip.hide(); };
  const hit = el('rect', { x: pad.l, y: 0, width: W - pad.l - pad.r, height: H, fill: 'transparent' }, svg);
  hit.addEventListener('pointermove', move); hit.addEventListener('pointerdown', move); hit.addEventListener('pointerleave', leave);
}

// Stacked bars: rows [{label, tip, parts: [values in series order]}], series [{name, color}].
// 2px surface gap between segments; only the top segment gets rounded corners.
export function stackedBars(host, rows, series, { height = 220, line } = {}) {
  const { svg, W, H } = frame(host, height);
  if (!rows.length) { host.innerHTML = '<p class="chart-empty">Nothing to show yet.</p>'; return; }
  const pad = { l: 52, r: 8, t: 12, b: 26 };
  const tot = rows.map((r) => r.parts.reduce((a, b) => a + (b || 0), 0));
  const ticks = niceTicks(0, Math.max(1, ...tot, ...(line ? line.values : [])));
  const y1 = ticks[ticks.length - 1];
  const Y = (v) => pad.t + (1 - v / y1) * (H - pad.t - pad.b);
  for (const t of ticks) {
    el('line', { x1: pad.l, x2: W - pad.r, y1: Y(t), y2: Y(t), class: t === 0 ? 'axis' : 'grid' }, svg);
    el('text', { x: pad.l - 8, y: Y(t) + 4, 'text-anchor': 'end', class: 'tick' }, svg).textContent = compact(t);
  }
  const slot = (W - pad.l - pad.r) / rows.length;
  const bw = Math.max(3, Math.min(22, slot - 2));
  const every = Math.ceil(rows.length / Math.max(2, Math.floor((W - pad.l) / 40)));
  rows.forEach((r, i) => {
    const cx = pad.l + slot * i + slot / 2, x = cx - bw / 2;
    let base = 0;
    const live = r.parts.map((v, k) => [v, k]).filter(([v]) => v > 0);
    live.forEach(([v, k], j) => {
      const yTop = Y(base + v), yBot = Y(base);
      const h = Math.max(0, yBot - yTop - (j ? 2 : 0));
      if (h >= 0.5) {
        const top = j === live.length - 1, rr = top ? Math.min(4, bw / 2, h) : 0, yb = yBot - (j ? 2 : 0), yt = yb - h;
        el('path', { d: `M${x},${yb}V${yt + rr}Q${x},${yt} ${x + rr},${yt}H${x + bw - rr}Q${x + bw},${yt} ${x + bw},${yt + rr}V${yb}Z`, fill: series[k].color }, svg);
      }
      base += v;
    });
    if (!((rows.length - 1 - i) % every)) el('text', { x: cx, y: H - 6, 'text-anchor': 'middle', class: 'tick' }, svg).textContent = r.label;
  });
  if (line) {
    const d = line.values.map((v, i) => `${i ? 'L' : 'M'}${(pad.l + slot * i + slot / 2).toFixed(1)},${Y(v).toFixed(1)}`).join('');
    el('path', { d, fill: 'none', stroke: line.color, 'stroke-width': 2, 'stroke-dasharray': '5 4' }, svg);
  }
  const band = el('rect', { y: pad.t, height: H - pad.t - pad.b, width: slot, class: 'band', opacity: 0 }, svg);
  svg.insertBefore(band, svg.firstChild);
  const tip = tooltip(host);
  const move = (e) => {
    const rect = svg.getBoundingClientRect();
    const i = Math.max(0, Math.min(rows.length - 1, Math.floor((e.clientX - rect.left - pad.l) / slot)));
    band.setAttribute('x', pad.l + slot * i); band.setAttribute('opacity', 1);
    const r = rows[i];
    tip.show(`<span>${r.tip || r.label}</span>${series.map((s, k) => (r.parts[k] ? `<div class="tip-row"><i style="background:${s.color}"></i>${s.name} <b>${money(r.parts[k])}</b></div>` : '')).join('')}<div class="tip-row tip-total">Total <b>${money(tot[i])}</b></div>${line ? `<div class="tip-row">${line.name} <b>${money(line.values[i])}</b></div>` : ''}`, pad.l + slot * i + slot / 2, Y(tot[i]));
  };
  const hit = el('rect', { x: pad.l, y: 0, width: W - pad.l - pad.r, height: H, fill: 'transparent' }, svg);
  hit.addEventListener('pointermove', move); hit.addEventListener('pointerdown', move);
  hit.addEventListener('pointerleave', () => { band.setAttribute('opacity', 0); tip.hide(); });
}
