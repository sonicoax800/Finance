// Pensions › Income › Income target: tax year by tax year, what each pension, pot, ISA and savings
// account pays against a monthly target after tax, and how each one grows.
import { fmt, fmtDate, todayISO, parseMoney } from './ledger.js';
import { targetPlan, targetSettings, MODES, ISA_LIMIT, tyLabel } from './target.js';
import { stackedBars, multiLine } from './charts.js';

const COLORS = ['var(--pot-1)', 'var(--pot-3)', 'var(--pot-2)', 'var(--pot-4)', 'var(--pot-5)', 'var(--pot-6)', '#7a6cd8', '#5d8a99', '#b0703c'];

export function installTarget(api) {
  const { esc, actions, views } = api;
  const L = () => api.L;
  const whole = (p) => fmt(Math.round((p || 0) / 100) * 100).replace(/\.00$/, '');
  const dobOf = () => { const d = L().settings?.dob; return d && !/^\d{4}$/.test(String(d)) ? d : null; };
  const cfg = () => targetSettings(L());
  const save = (patch) => api.store.apply({ type: 'setSettings', settings: { penTarget: { ...cfg(), ...patch } }, noUndo: true, noAudit: true });
  const saveSrc = (id, patch) => { const c = cfg(); save({ sources: { ...c.sources, [id]: { ...(c.sources?.[id] || {}), ...patch } } }); };
  const setPen = (id, patch) => { const a = L().accounts.find((x) => x.id === id); if (a) api.store.apply({ type: 'upsertAccount', account: { ...a, pension: { ...a.pension, ...patch } } }); };
  const opened = () => { try { return JSON.parse(sessionStorage.getItem('tgOpen') || '{}'); } catch { return {}; } };
  document.addEventListener('toggle', (e) => {
    const d = e.target; if (!d.matches?.('details[data-fold]')) return;
    const o = opened(); o[d.dataset.fold] = d.open; sessionStorage.setItem('tgOpen', JSON.stringify(o));
  }, true);
  const isOpen = (k) => !!opened()[k];
  const inToday = () => sessionStorage.getItem('tgMoney') === 'today';

  api.targetCard = () => {
    const dob = dobOf(); if (!dob) return '';
    const T = targetPlan(L(), todayISO(), dob);
    if (T.needDob || !T.rows.length) return '';
    const msg = T.firstShort ? `Short from ${T.firstShort.label}` : `Met every year to ${T.rows[T.rows.length - 1].label}`;
    return `<a class="card link-card target-link" href="#/target"><span><b>Income target: ${whole(T.cfg.monthly)} a month after tax</b><small>${msg}${T.higher.length ? ` · 40% tax in ${T.higher.length} year${T.higher.length === 1 ? '' : 's'}` : ''}. Plan each pot, ISA and savings account, tax year by tax year.</small></span><span class="chev">›</span></a>`;
  };

  views.target = () => {
    const l = L(), today = todayISO(), dob = dobOf();
    const head = '<header><a href="#/pensions/income" class="back">‹ Income</a><a class="link" href="#/help/pensions">Help</a></header><h1 class="pad">Income target</h1>';
    if (!dob) return `${head}<section class="card"><p class="small">Add your date of birth on the Pensions tab first.</p></section>`;
    const T = targetPlan(l, today, dob);
    const real = inToday();
    const m = (v, r) => (real ? Math.round(v / r.k) : v); // each year's money, or today's
    const used = T.srcs.filter((s) => s.mode !== 'off');
    const f = T.rows[0];
    const full = T.rows.find((r) => r.frac > 0.99) || f; // first full tax year, for the monthly figures
    // income each month after tax, by part, against the target
    const pots = used.filter((s) => s.kind === 'pot');
    const freeOf = (r) => pots.reduce((t, s) => t + (r.per[s.id]?.free || 0), 0);
    const valOf = (r, id) => (id === 'free' ? freeOf(r) : pots.some((s) => s.id === id) ? (r.after[id] || 0) - (r.per[id]?.free || 0) : r.after[id] || 0);
    const parts = [{ id: 'db', name: 'Final salary' }, { id: 'state', name: 'State Pension' }, ...used.map((s) => ({ id: s.id, name: s.kind === 'pot' ? `${s.a.name}, taxed` : s.a.name })), { id: 'free', name: 'Pots, tax-free quarter' }]
      .map((p, i) => ({ ...p, color: COLORS[i % COLORS.length] }))
      .filter((p) => T.rows.some((r) => valOf(r, p.id) > 0));
    const colorOf = (id) => parts.find((p) => p.id === id)?.color || COLORS[(2 + used.indexOf(used.find((s) => s.id === id))) % COLORS.length];
    const perMonth = (r, v) => Math.round(m(v, r) / 12 / (r.frac || 1));
    const inc = api.chart((h) => stackedBars(h, T.rows.map((r) => ({ label: r.label.slice(2, 4), tip: `${r.label}, age ${r.age}${r.over > 100 ? ' · some taxed at 40%' : ''}`, parts: parts.map((p) => perMonth(r, valOf(r, p.id))) })), parts,
      { line: { name: 'Target', color: 'var(--ink)', values: T.rows.map((r) => perMonth(r, r.target)) }, height: 210 }));
    const balChart = used.length ? api.chart((h) => multiLine(h, T.rows.map((r) => r.label.slice(2, 4)), used.map((s) => ({ name: s.a.name, color: colorOf(s.id), values: T.rows.map((r) => m(r.bal[s.id], r)) })), { tips: T.rows.map((r) => `${r.label}, age ${r.age}`), height: 190 })) : '';
    const capped = T.srcs.filter((s) => s.capped);
    const status = T.firstShort
      ? `<p class="bill-warn">Short of the target in ${T.short.length} year${T.short.length === 1 ? '' : 's'}, from ${T.firstShort.label}.${capped.length ? ` ${capped.map((s) => esc(s.a.name)).join(' and ')} stopped to keep you out of 40% tax.` : ''} Take from another pot, ISA or savings account, or lower the target.</p>`
      : `<p class="bill-ok">✓ Met every year from ${f.label} to ${T.rows[T.rows.length - 1].label}.</p>`;
    const higher = T.higher.length ? `<p class="bill-warn">Some income is taxed at 40% in ${T.higher.map((r) => r.label).slice(0, 4).join(', ')}${T.higher.length > 4 ? ` and ${T.higher.length - 4} more` : ''}: about ${whole(T.higher[0].over)} over the limit in ${T.higher[0].label}.</p>` : '<p class="bill-ok">✓ No income taxed at 40%.</p>';
    const gtd = [...T.finals.filter((x) => x.amount).map((x) => `<li><span>${esc(x.a.name)}</span><span>${whole(x.amount)} a year from ${fmtDate(x.from)}</span></li>`),
      ...T.states.filter((x) => x.amount).map((x) => `<li><span>${esc(x.a.name)}</span><span>${whole(x.amount)} a year in today's money, from ${fmtDate(x.from)}</span></li>`)].join('');
    const savers = T.srcs.filter((s) => s.taxed);
    const card = (s) => {
      const r1 = T.rows.find((r) => r.per[s.id] && r.frac > 0.99) || T.rows.find((r) => r.per[s.id]);
      const ats = [T.rows[9], T.rows[19], T.rows[T.rows.length - 1]].filter(Boolean).map((r) => `${whole(m(r.bal[s.id], r))} by ${r.label}`);
      const modes = MODES[s.kind];
      const what = s.mode === 'off' ? (s.kind === 'pot' ? `Left invested, growing ${s.growth - s.charge}% a year after charges. ` : `Left alone${s.taxed ? '; its interest is still taxed each year' : ''}. `)
        : r1 ? `In ${r1.label}: <b>${whole(m(r1.per[s.id].cash, r1))}</b>${s.kind === 'pot' ? `, ${whole(m(r1.per[s.id].free, r1))} of it tax-free` : s.mode === 'interest' ? ' of interest, the capital stays' : ', tax-free to take out'}. ` : 'Not needed: your target is already met. ';
      const result = `${what}${s.runsOut ? `<b>Runs out in ${tyLabel(s.runsOut)}.</b>` : `Worth ${ats.join(', ')}.`}`;
      const input = s.mode === 'pct' ? `<label class="tg-val"><input inputmode="decimal" data-on="change" data-act="tgPct" data-id="${s.id}" value="${s.pct || ''}" placeholder="0" aria-label="% a year">%</label>`
        : s.mode === 'amount' ? `<label class="tg-val">£<input inputmode="decimal" data-on="change" data-act="tgAmount" data-id="${s.id}" value="${Math.round(s.amount / 100) || ''}" placeholder="0" aria-label="£ a year in today's money"></label>` : '';
      const tfcBit = s.kind === 'pot' ? `<label class="tg-row"><span>Tax-free part</span><select data-on="change" data-act="tgTfc" data-id="${s.id}"><option value="1" ${s.tfc ? 'selected' : ''}>A quarter of each slice</option><option value="0" ${s.tfc ? '' : 'selected'}>None: already crystallised</option></select></label>
        ${s.mode !== 'off' && s.tfc ? `<p class="foot">${s.tfcEnds != null ? `Your lump sum allowance (${whole(T.tfcAllowance)} left) runs out in ${tyLabel(s.tfcEnds)}; after that every slice is taxed.` : `${whole(s.freeTotal)} tax-free in all, from ${whole(T.tfcAllowance)} of lump sum allowance left.`}</p>` : ''}` : '';
      const topBit = s.topUp ? `<label class="tg-row"><span>Add each April from</span><select data-on="change" data-act="tgTopFrom" data-id="${s.id}"><option value="">Nothing</option>${savers.map((x) => `<option value="${x.id}" ${s.topUp.from === x.id ? 'selected' : ''}>${esc(x.a.name)}</option>`).join('')}</select></label>
        ${s.topUp.from ? `<label class="tg-row"><span>Amount each April</span><span class="tg-val">£<input inputmode="decimal" data-on="change" data-act="tgTopAmt" data-id="${s.id}" value="${Math.round(s.topUp.amount / 100) || ''}" placeholder="20000"></span></label>` : ''}` : '';
      return `<section class="card tg-src${s.mode === 'off' ? ' off' : ''}" data-src="${s.id}">
        <div class="tg-top"><span class="tg-name"><b>${esc(s.a.name)}</b><small>${s.kind === 'pot' ? 'Pension pot' : s.a.type === 'isa' ? 'ISA' : s.taxed ? 'Savings, interest taxed' : 'Investments'} · ${whole(s.start)} at the start</small></span></div>
        <div class="tg-mode"><select data-on="change" data-act="tgMode" data-id="${s.id}" aria-label="What to do with ${esc(s.a.name)}">${Object.entries(modes).map(([k, v]) => `<option value="${k}" ${s.mode === k ? 'selected' : ''}>${v}</option>`).join('')}</select>${input}</div>
        <p class="small tg-res">${result}</p>
        ${tfcBit}${topBit}
        <details class="tg-more" data-fold="more:${s.id}" ${isOpen('more:' + s.id) ? 'open' : ''}><summary>${s.kind === 'pot' ? 'Growth' : 'Interest or growth'} ${s.growth}%${s.charge ? ` · charges ${s.charge}%` : ''}${s.charge2 != null && s.chargeFrom ? `, ${s.charge2}% from ${fmtDate(s.chargeFrom)}` : ''}</summary><div class="tg-ctl">
          <label><span>${s.kind === 'pot' ? 'Growth' : 'Interest or growth'} % a year</span><input inputmode="decimal" data-on="change" data-act="tgGrowth" data-id="${s.id}" data-pot="${s.kind === 'pot' ? 1 : ''}" value="${s.growth}"></label>
          <label><span>Charges % a year</span><input inputmode="decimal" data-on="change" data-act="tgCharge" data-id="${s.id}" data-pot="${s.kind === 'pot' ? 1 : ''}" value="${s.charge ?? ''}"></label>
          <label><span>Charges change to %</span><input inputmode="decimal" data-on="change" data-act="tgCharge2" data-id="${s.id}" data-pot="${s.kind === 'pot' ? 1 : ''}" value="${s.charge2 ?? ''}" placeholder="—"></label>
          <label><span>from</span><input type="date" data-on="change" data-act="tgChargeFrom" data-id="${s.id}" data-pot="${s.kind === 'pot' ? 1 : ''}" value="${s.chargeFrom || ''}"></label>
        </div>${s.charges ? `<p class="foot">Over the plan: growth ${whole(s.growthTotal)}, charges ${whole(s.charges)}, taken ${whole(s.taken)}.</p>` : ''}</details></section>`;
    };
    const isaOver = T.rows.find((r) => r.isaIn >= ISA_LIMIT && T.srcs.filter((s) => s.topUp?.from).reduce((t, s) => t + s.topUp.amount, 0) > ISA_LIMIT);
    const table = `<details class="card" data-fold="table" ${isOpen('table') ? 'open' : ''}><summary><b>Tax year by tax year</b> <small>before tax unless shown</small></summary><div class="table-wrap"><table class="cost-proj tg-table">
      <thead><tr><th>Tax year</th><th>Age</th><th>Final salary</th><th>State</th>${used.map((s) => `<th>${esc(s.a.name)}</th>`).join('')}<th>Savings interest</th><th>Tax-free</th><th>Tax</th><th>After tax</th><th>Target</th><th>±</th></tr></thead>
      <tbody>${T.rows.map((r) => `<tr class="${r.over > 100 ? 'tg-40' : ''}"><td>${r.label}${r.frac < 0.99 ? '*' : ''}</td><td>${r.age}</td><td>${whole(m(r.db, r))}</td><td>${whole(m(r.state, r))}</td>${used.map((s) => `<td>${r.per[s.id] ? whole(m(r.per[s.id].cash, r)) : '—'}</td>`).join('')}<td>${whole(m(r.savingsIncome, r))}</td><td>${whole(m(Object.values(r.per).reduce((t, x) => t + x.free, 0), r))}</td><td>${whole(m(r.tax, r))}${r.over > 100 ? ' ⚠' : ''}</td><td>${whole(m(r.net, r))}</td><td>${whole(m(r.target, r))}</td><td class="${r.diff < -1200 ? 'neg' : 'pos'}">${r.diff < -1200 ? '−' : '+'}${whole(Math.abs(m(r.diff, r)))}</td></tr>`).join('')}</tbody></table></div>
      <p class="foot">${f.frac < 0.99 ? `* ${f.label} is part of a year, from ${fmtDate(T.start)}. ` : ''}⚠ marks a year with income in the 40% band. Savings interest is counted as income whether you take it or not.</p></details>`;
    return `${head}
      <section class="card tg-head">
        <label class="tg-target"><span>Each month after tax</span><span class="tg-amt">£<input inputmode="decimal" data-on="change" data-act="tgMonthly" value="${Math.round(T.cfg.monthly / 100)}" aria-label="Target each month after tax"></span></label>
        <p class="small">In today's money, rising ${T.inflation}% a year with inflation. Starts <input type="date" class="tg-date" data-on="change" data-act="tgStartDate" value="${T.start}" aria-label="Start date">, to age ${T.untilAge}.</p>
        ${status}${higher}
        ${full ? `<div class="stat-row"><div><span>Tax in ${full.label}</span><b>${whole(m(full.tax, full))}</b></div><div><span>Charges in all</span><b>${whole(T.charges)}</b></div><div><span>Left at the end</span><b>${whole(T.srcs.reduce((t, s) => t + s.bal, 0))}</b></div></div>` : ''}
      </section>
      ${gtd ? `<section class="card"><h2>Guaranteed income</h2><ul class="tg-gtd">${gtd}</ul><p class="foot">Each rises by its own yearly increase. Final salary pensions have no charges you pay.</p></section>` : ''}
      <div class="seg small center-seg"><button class="${real ? '' : 'on'}" data-act="tgMoney" data-v="year">Each year's money</button><button class="${real ? 'on' : ''}" data-act="tgMoney" data-v="today">Today's money</button></div>
      <section class="card"><h2>Income each month, after tax</h2>${inc}
        <ul class="pot-key">${parts.map((p) => { const r = T.rows.find((x) => valOf(x, p.id) > 0 && x.frac > 0.99) || T.rows.find((x) => valOf(x, p.id) > 0); return `<li><i style="background:${p.color}"></i><span>${esc(p.name)}<small> ${r.label}</small></span><b>${whole(perMonth(r, valOf(r, p.id)))}</b></li>`; }).join('')}${full ? `<li><i class="tg-dash"></i><span>Target<small> ${full.label}</small></span><b>${whole(perMonth(full, full.target))}</b></li>` : ''}</ul>
        <p class="foot">Bars are tax years (27 is ${tyLabel(2027)}). Tap one to see it.</p></section>
      ${balChart ? `<section class="card"><h2>What's left in each</h2>${balChart}<p class="foot">At the end of each tax year, after what you take, growth and charges.</p></section>` : ''}
      <div class="group-head"><h2>Each pot and account</h2></div>
      <p class="pad small">Set amounts are taken first. Then each one set to fill the gap tops up to the target, in the order below; a pot stops before your income reaches the 40% band. From a pot, a quarter of each slice is tax-free and the rest is taxed. ISAs are tax-free; savings interest is taxed each year.</p>
      ${isaOver ? `<p class="bill-warn pad">Your ISA top-ups come to more than the ${whole(ISA_LIMIT)} yearly ISA allowance, so only the first ${whole(ISA_LIMIT)} goes in each year.</p>` : ''}
      ${T.srcs.map(card).join('')}
      ${table}
      <p class="foot pad">A guide. Tax uses each year's announced rates (savings interest at 24% basic rate from April 2027), thresholds frozen to April 2031 and rising with prices after. Tax-free cash stops once the lump sum allowance is used. Not advice.</p>`;
  };

  actions.tgMoney = (el) => { sessionStorage.setItem('tgMoney', el.dataset.v); api.render(); };
  actions.tgMonthly = (el) => { const v = parseMoney(el.value); if (v > 0) save({ monthly: v }); else api.render(); };
  actions.tgStartDate = (el) => save({ start: el.value || null });
  actions.tgMode = (el) => saveSrc(el.dataset.id, { mode: el.value });
  actions.tgPct = (el) => { const v = parseFloat(String(el.value).replace('%', '')); saveSrc(el.dataset.id, { pct: isFinite(v) && v >= 0 && v <= 100 ? v : 0 }); };
  actions.tgAmount = (el) => saveSrc(el.dataset.id, { amount: Math.max(0, parseMoney(el.value) || 0) });
  actions.tgTfc = (el) => setPen(el.dataset.id, { tfc: el.value === '1' });
  actions.tgTopFrom = (el) => { const c = cfg().sources?.[el.dataset.id]?.topUp || {}; saveSrc(el.dataset.id, { topUp: { ...c, from: el.value || null, amount: c.amount || (el.value ? 2000000 : 0) } }); };
  actions.tgTopAmt = (el) => { const c = cfg().sources?.[el.dataset.id]?.topUp || {}; saveSrc(el.dataset.id, { topUp: { ...c, amount: Math.max(0, parseMoney(el.value) || 0) } }); };
  const pc = (v) => (String(v).trim() === '' ? '' : String(parseFloat(v) || 0));
  // a pot's growth and charges belong to the pension itself; an account's to this plan
  const field = (key, val) => (el) => (el.dataset.pot ? setPen(el.dataset.id, { [key]: val(el.value) }) : saveSrc(el.dataset.id, { [key]: val(el.value) }));
  actions.tgGrowth = field('growth', pc);
  actions.tgCharge = field('charge', pc);
  actions.tgCharge2 = field('charge2', pc);
  actions.tgChargeFrom = field('chargeFrom', (v) => v || '');
}
