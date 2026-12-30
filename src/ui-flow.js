// Where it comes from, where it goes (#/flow): a flow picture for the last 12 months or a year of your plan.
// Also: one-off costs in the plan (#/costs).
import { todayISO, uid, fmtDate, parseMoney } from './ledger.js';
import { targetPlan, targetSettings, oneOffList } from './target.js';
import { flowLast12, flowPlanYear } from './flow.js';

const COLS = ['#2a6fd0', '#13a37a', '#7fb2ee', '#e3a72f', '#a2569b', '#c46a2b', '#6b7d74', '#9cc7a8'];

export function sankey(ins, outs, { W = 330, H = 380, esc = (s) => s } = {}) {
  const gap = 6, lw = 88, rw = 100, nw = 10;
  const x0 = lw, x1 = W - rw - nw;
  const tot = Math.max(1, ins.reduce((t, x) => t + x.value, 0), outs.reduce((t, x) => t + x.value, 0));
  const n = Math.max(ins.length, outs.length);
  const scale = (H - gap * (n - 1)) / tot;
  const place = (list) => { const hs = list.map((x) => Math.max(2, x.value * scale)); const g = list.length > 1 ? (H - hs.reduce((t, h) => t + h, 0)) / (list.length - 1) : 0; let y = 0; return list.map((x, i) => { const o = { ...x, y, h: hs[i] }; y += hs[i] + Math.max(gap, g); return o; }); };
  const Lp = place(ins), Rp = place(outs);
  const colorIn = (x, i) => (x.short ? '#b23c17' : x.savings ? '#8a8f8b' : COLS[i % COLS.length]);
  const colorOut = (x, i) => (x.tax ? '#8a8f8b' : x.saved ? '#0e5e49' : x.oneOff ? '#d98b4a' : ['#c46a2b', '#e3a72f', '#a2569b', '#13a37a', '#6b7d74', '#2a6fd0'][i % 6]);
  let ribbons = '';
  const lo = Lp.map((l) => ({ ...l, off: 0, left: l.value })), ro = Rp.map((r) => ({ ...r, off: 0, left: r.value }));
  let i = 0, j = 0;
  while (i < lo.length && j < ro.length) {
    const amt = Math.min(lo[i].left, ro[j].left), h = amt * scale * (lo[i].h / Math.max(1, lo[i].value * scale));
    const ya = lo[i].y + lo[i].off, yb = ro[j].y + ro[j].off, m = (x0 + nw + x1) / 2;
    const hb = amt * scale * (ro[j].h / Math.max(1, ro[j].value * scale));
    if (h > 0.3) ribbons += `<path d="M${x0 + nw} ${ya.toFixed(1)} C${m} ${ya.toFixed(1)} ${m} ${yb.toFixed(1)} ${x1} ${yb.toFixed(1)} L${x1} ${(yb + hb).toFixed(1)} C${m} ${(yb + hb).toFixed(1)} ${m} ${(ya + h).toFixed(1)} ${x0 + nw} ${(ya + h).toFixed(1)} Z" fill="${colorIn(lo[i], i)}" fill-opacity=".28"/>`;
    lo[i].off += h; ro[j].off += hb; lo[i].left -= amt; ro[j].left -= amt;
    if (lo[i].left <= 0.5) i++;
    if (ro[j].left <= 0.5) j++;
  }
  const money = (v) => '£' + Math.round(v / 100).toLocaleString('en-GB');
  const short = (s, n2) => (s.length > n2 ? s.slice(0, n2 - 1) + '…' : s);
  // labels: centred on their bar, but pushed apart so they never overlap
  const spread = (list) => {
    const LH = 25, ys = list.map((x) => x.y + x.h / 2 - 2);
    for (let k = 1; k < ys.length; k++) ys[k] = Math.max(ys[k], ys[k - 1] + LH);
    const over = ys.length ? ys[ys.length - 1] - (H - 4) : 0;
    if (over > 0) { ys[ys.length - 1] -= over; for (let k = ys.length - 2; k >= 0; k--) ys[k] = Math.min(ys[k], ys[k + 1] - LH); }
    return ys;
  };
  const yl = spread(Lp), yr = spread(Rp);
  const label = (x, cy, tx, anchor, n2) => `<text x="${tx}" y="${cy.toFixed(1)}" text-anchor="${anchor}" font-size="11" fill="currentColor"><tspan font-weight="600">${esc(short(x.name, n2))}</tspan><tspan x="${tx}" dy="12" fill="var(--muted)">${money(x.value)}</tspan></text>`;
  const nodes = Lp.map((x, k) => `<rect x="${x0}" y="${x.y.toFixed(1)}" width="${nw}" height="${x.h.toFixed(1)}" rx="2" fill="${colorIn(x, k)}"/>${label(x, yl[k], x0 - 5, 'end', 13)}`).join('')
    + Rp.map((x, k) => `<rect x="${x1}" y="${x.y.toFixed(1)}" width="${nw}" height="${x.h.toFixed(1)}" rx="2" fill="${colorOut(x, k)}"/>${label(x, yr[k], x1 + nw + 5, 'start', 16)}`).join('');
  const aria = `In: ${ins.map((x) => `${x.name} ${money(x.value)}`).join(', ')}. Out: ${outs.map((x) => `${x.name} ${money(x.value)}`).join(', ')}.`;
  const top0 = Math.min(0, ...yl, ...yr) - 12;
  return `<svg class="fl-svg" viewBox="0 ${top0.toFixed(0)} ${W} ${(H + 22 - top0).toFixed(0)}" role="img" aria-label="${esc(aria)}">${ribbons}${nodes}</svg>`;
}

export function installFlow(api) {
  const { esc, views, actions } = api;
  const L = () => api.store.ledger;
  const gbp = (p) => '£' + Math.round((p || 0) / 100).toLocaleString('en-GB');
  const dob = () => L().settings?.dob || null;
  const list = (items) => `<ul class="cp-lines">${items.map((x) => `<li><span>${esc(x.name)}</span><b>${gbp(x.value)}</b></li>`).join('')}</ul>`;

  // ---------- the flow picture
  views.flow = () => {
    const l = L(), today = todayISO();
    const T = dob() ? targetPlan(l, today, dob(), {}) : null;
    const rows = T && !T.needDob ? T.rows : [];
    const pick = sessionStorage.getItem('flYear') || 'last';
    const head = `<header><a href="#/target" class="back">‹ Plan</a><a class="link" href="#/help/flow">Help</a></header><h1 class="pad">Where it comes from, where it goes</h1>`;
    const sel = `<label class="ip-field al-first"><span>Which year</span><select data-on="change" data-act="flYear" aria-label="Which year">
      <option value="last" ${pick === 'last' ? 'selected' : ''}>Last 12 months, from your accounts</option>
      ${rows.map((r) => `<option value="${r.y}" ${String(r.y) === pick ? 'selected' : ''}>${r.label}, your plan (age ${r.age})</option>`).join('')}</select></label>`;
    let F, title, sub, points = [];
    if (pick === 'last' || !rows.length) {
      F = flowLast12(l, today);
      title = 'Last 12 months'; sub = `${fmtDate(F.from)} to ${fmtDate(F.to)}, from your transactions. Transfers between your accounts are left out.`;
      const tin = F.ins.filter((x) => !x.savings).reduce((t, x) => t + x.value, 0);
      if (F.saved > 0) points.push(`You kept ${gbp(F.saved)}, ${Math.round(F.saved / Math.max(1, tin) * 100)}% of what came in.`);
      else if (F.saved < 0) points.push(`You spent ${gbp(-F.saved)} more than came in, from savings.`);
      const big = F.outs.filter((x) => !x.saved)[0]; if (big) points.push(`The biggest spend was ${esc(big.name)}: ${gbp(big.value)}.`);
    } else {
      const r = rows.find((x) => String(x.y) === pick) || rows[0];
      F = flowPlanYear(T, r);
      title = `${r.label}, your plan`; sub = `Age ${r.age}, in today's money${r.frac < 0.99 ? ', part of the year' : ''}.`;
      const tax = F.outs.find((x) => x.tax);
      const tin = F.ins.filter((x) => !x.short).reduce((t, x) => t + x.value, 0);
      if (tax) points.push(`Tax is ${gbp(tax.value)}, ${Math.round(tax.value / Math.max(1, tin) * 100)}% of income.`);
      const one = F.outs.find((x) => x.oneOff); if (one) points.push(`One-off costs of ${gbp(one.value)} this year.`);
      const left = F.outs.find((x) => x.saved); if (left) points.push(`${gbp(left.value)} more than your target comes in.`);
      if (F.short) points.push(`${gbp(F.short)} short of your target this year.`);
    }
    if (!F || !F.ins.length) return `${head}${sel}<section class="card"><p class="small">Nothing to show for this year yet.</p></section>`;
    return `${head}${sel}
      <section class="card fl-card"><div class="cp-row"><b>${esc(title)}</b><b>${gbp(F.total)}</b></div><p class="small">${esc(sub)}</p>
        ${sankey(F.ins, F.outs, { esc })}</section>
      ${points.length ? `<section class="card"><h2>What stands out</h2>${points.map((p) => `<p class="small">${p}</p>`).join('')}</section>` : ''}
      <details class="card" data-fold="flTable"><summary><b>The figures</b><small class="ip-blk">In and out, as a list</small></summary>
        <h3>In</h3>${list(F.ins)}<h3>Out</h3>${list(F.outs)}</details>`;
  };
  actions.flYear = (el) => { sessionStorage.setItem('flYear', el.value); api.render(); };

  // ---------- one-off costs
  const cfg = () => targetSettings(L());
  const saveCosts = (arr) => api.store.apply({ type: 'setSettings', settings: { penTarget: { ...cfg(), oneOffs: arr } } });
  views.oneoffs = () => {
    const l = L(), today = todayISO();
    const head = `<header><a href="#/target" class="back">‹ Plan</a><a class="link" href="#/help/costs">Help</a></header><h1 class="pad">One-off costs</h1>`;
    const T = dob() ? targetPlan(l, today, dob(), {}) : null;
    if (!T || T.needDob) return `${head}<section class="card al-first"><p class="small">Add your date of birth on Retirement › Pensions first.</p></section>`;
    const costs = cfg().oneOffs || [];
    const endIso = new Date(Date.parse(dob()) + T.untilAge * 365.25 * 86400000).toISOString().slice(0, 10);
    const all = oneOffList(costs, T.start, endIso);
    const total = all.reduce((t, x) => t + x.amount, 0);
    const O = costs.length && api.oddsWith ? api.oddsWith({}) : null;
    const O0 = costs.length && api.oddsWith ? api.oddsWith({ override: { oneOffs: [] } }) : null;
    const pct = (o) => (!o ? '…' : o.error || o.needDob ? '—' : `${o.pct}%`);
    const times = (o) => all.filter((x) => x.id === o.id).length;
    const items = costs.map((o) => `<li><button class="row mrow cs-row" data-act="costEdit" data-id="${o.id}"><span class="ml"><b>${esc(o.name)}</b><small class="msub">${fmtDate(o.date)}${o.every ? `, then every ${o.every} years` : ''}</small></span><span class="mx"><b>${gbp(o.amount)}</b>${o.every ? `<small class="msub">${times(o)} time${times(o) === 1 ? '' : 's'} to ${T.untilAge}</small>` : ''}</span></button></li>`).join('');
    // a bar a year: spending at the target, plus one-off costs on top
    const rows = T.rows, max = Math.max(1, ...rows.map((r) => r.target / r.k / Math.max(r.frac, 0.01)));
    const bw = Math.max(3, Math.floor(320 / Math.max(1, rows.length)) - 2);
    const bars = rows.map((r, i) => { const base = (r.target - r.oneOff) / r.k / Math.max(r.frac, 0.01), one = r.oneOff / r.k / Math.max(r.frac, 0.01); const hb = 100 * base / max, ho = 100 * one / max; const x = 4 + i * (bw + 2);
      return `<rect x="${x}" y="${110 - hb}" width="${bw}" height="${hb}" rx="2" fill="var(--series-line)"/>${one ? `<rect x="${x}" y="${108 - hb - ho}" width="${bw}" height="${ho}" rx="2" fill="#e3a72f"/>` : ''}`; }).join('');
    return `${head}
      <p class="pad small ip-intro al-first">Big costs on a date, on top of your monthly income, in today's money. They rise with prices to the date you pay, come first from cash, then in your plan's order, and Will it last? includes them.</p>
      ${costs.length ? `<section class="card"><div class="stat-row"><div><span>Planned</span><b>${gbp(total)}</b></div><div><span>Odds now</span><b>${pct(O)}</b></div><div><span>Without them</span><b>${pct(O0)}</b></div></div></section>
      <section class="card"><ul class="list">${items}</ul></section>` : `<section class="card"><p class="small">No one-off costs yet.</p></section>`}
      <div class="buttons pad"><button class="primary" data-act="costEdit">Add a cost</button></div>
      ${costs.length ? `<section class="card"><h2>On your plan's years</h2><svg class="fl-bars" viewBox="0 0 330 126" role="img" aria-label="Spending each year to ${T.untilAge}, with one-off costs on top">${bars}<text x="4" y="124" font-size="10" fill="var(--muted)">${rows[0]?.label || ''}</text><text x="326" y="124" text-anchor="end" font-size="10" fill="var(--muted)">${rows[rows.length - 1]?.label || ''}</text></svg>
        <div class="legend"><span><i style="background:var(--series-line)"></i>Income target</span><span><i style="background:#e3a72f"></i>One-off costs</span></div></section>` : ''}`;
  };
  actions.costEdit = (el) => {
    const costs = cfg().oneOffs || [];
    const o = costs.find((x) => x.id === el.dataset.id) || { id: uid('o'), name: '', amount: 0, date: '', every: 0 };
    const isNew = !costs.some((x) => x.id === o.id);
    const w = api.modal(isNew ? 'Add a cost' : 'One-off cost', `<form class="form">
      <label><span>What it's for</span><input name="name" required value="${esc(o.name)}" placeholder="e.g. New car"></label>
      <div class="two"><label><span>Amount, today's money</span><span class="wf-in">£<input name="amount" inputmode="decimal" required value="${o.amount ? (o.amount / 100).toFixed(0) : ''}"></span></label>
      <label><span>When</span><input type="month" name="date" required value="${esc((o.date || '').slice(0, 7))}"></label></div>
      <div class="two"><label><span>Repeats every</span><select name="every"><option value="0">Doesn't repeat</option>${[1, 2, 3, 4, 5, 6, 7, 8, 10, 12, 15].map((n) => `<option value="${n}" ${+o.every === n ? 'selected' : ''}>${n} year${n === 1 ? '' : 's'}</option>`).join('')}</select></label>
      <label><span>Until (optional)</span><input type="month" name="until" value="${esc((o.until || '').slice(0, 7))}"></label></div>
      <div class="buttons">${isNew ? '' : '<button type="button" class="danger" data-del>Delete</button>'}<button class="primary">Save</button></div></form>`);
    const form = w.querySelector('form');
    w.querySelector('[data-del]')?.addEventListener('click', () => { saveCosts(costs.filter((x) => x.id !== o.id)); api.closeModal(); });
    form.addEventListener('submit', (e) => {
      e.preventDefault();
      const amount = Math.round(Math.abs(parseMoney(form.amount.value) || 0));
      if (!amount || !form.date.value) return;
      const next = { ...o, name: form.name.value.trim() || 'Cost', amount, date: form.date.value + '-01', every: +form.every.value || 0, until: form.until.value ? form.until.value + '-28' : null };
      saveCosts(isNew ? [...costs, next] : costs.map((x) => (x.id === o.id ? next : x)));
      api.closeModal();
    });
  };
}
