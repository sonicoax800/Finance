// Budgets, forecast, goals and retirement planner (Reports tabs).
import { uid, fmt, fmtWhole, fmtDate, todayISO, parseMoney, accountById, currencyOf, toBase, categoryName, monthsBetween } from './ledger.js';
import { goalPace } from './insights.js';
import { incomePlan } from './retire.js';
import { budgetStatus, budgetLabel, suggestBudgets, forecast, goalStatus, costLines, costProjection } from './plan.js';
import { valueOf } from './invest.js';
import { multiLine, monthLabel } from './charts.js';

export function installPlan(api) {
  const { esc, $, $$, actions } = api;
  const L = () => api.L;
  const statusOf = (pct) => (pct > 1 ? 'bad' : pct >= 0.9 ? 'mid' : 'ok');
  const monthEnd = (k) => { const [y, m] = k.split('-').map(Number); return new Date(Date.UTC(y, m, 0)).toISOString().slice(0, 10); };
  const shiftMonth = (k, n) => { const [y, m] = k.split('-').map(Number); const d = new Date(Date.UTC(y, m - 1 + n, 1)); return d.toISOString().slice(0, 7); };

  // ---------------- budgets
  api.reportTabs.push({ id: 'budgets', label: 'Budgets', render: () => {
    const l = L(), today = todayISO();
    if (!l.budgets.length) {
      return `<section class="card"><h2>Budgets</h2><p class="small">Set a monthly amount for a category or a whole group, such as Groceries or Bills, and see how much is left as the month goes on. Over-budget categories are flagged on the Accounts screen.</p>
        <div class="btn-row"><a class="btn primary" href="#/costs">Suggest from my last 12 months</a><button data-act="budgetNew">Add a budget</button></div></section>`;
    }
    const k = sessionStorage.getItem('budgetMonth') || today.slice(0, 7);
    const ytd = sessionStorage.getItem('budgetYtd') === '1';
    const from = ytd ? `${k.slice(0, 4)}-01-01` : `${k}-01`;
    const to = monthEnd(k) > today ? today : monthEnd(k);
    const months = ytd ? +k.slice(5, 7) : 1;
    const st = budgetStatus(l, from, to, months);
    const tot = st.reduce((s, x) => ({ limit: s.limit + x.limit, spent: s.spent + x.spent }), { limit: 0, spent: 0 });
    const label = ytd ? `January to ${monthLabel(k)}` : monthLabel(k);
    const dayFrac = !ytd && k === today.slice(0, 7) ? +today.slice(8, 10) / +monthEnd(k).slice(8, 10) : null;
    return `<div class="month-pick"><button class="step" data-act="budgetMonth" data-v="${shiftMonth(k, -1)}" aria-label="Previous month">‹</button><b>${label}</b>
        <button class="step" data-act="budgetMonth" data-v="${shiftMonth(k, 1)}" ${k >= today.slice(0, 7) ? 'disabled' : ''} aria-label="Next month">›</button></div>
      <div class="seg small center-seg"><button class="${!ytd ? 'on' : ''}" data-act="budgetYtd" data-v="0">Month</button><button class="${ytd ? 'on' : ''}" data-act="budgetYtd" data-v="1">Year to date</button></div>
      <section class="card report">
        <div class="stat-row"><div><span>Budgeted</span><b>${fmtWhole(tot.limit)}</b></div><div><span>Spent</span><b>${fmtWhole(tot.spent)}</b></div><div><span>${tot.limit - tot.spent >= 0 ? 'Left' : 'Over'}</span><b class="${tot.limit - tot.spent < 0 ? 'neg' : 'pos'}">${fmtWhole(Math.abs(tot.limit - tot.spent))}</b></div></div>
        ${dayFrac ? `<p class="foot">${Math.round(dayFrac * 100)}% of the month has gone. The marker on each bar shows where spending would be if it were even through the month.</p>` : ''}
        <ul class="budgets">${st.map((x) => `<li><a href="#" data-act="budgetEdit" data-id="${x.budget.id}">
          <div class="b-top"><span>${esc(x.label)}</span><span><b>${fmtWhole(x.spent)}</b> of ${fmtWhole(x.limit)}</span></div>
          <div class="meter-track"><span class="meter-fill ${statusOf(x.pct)}" style="width:${Math.min(100, x.pct * 100).toFixed(1)}%"></span>${dayFrac ? `<i class="pace" style="left:${(dayFrac * 100).toFixed(1)}%"></i>` : ''}</div>
          <div class="meter-foot"><span>${x.left >= 0 ? `${fmtWhole(x.left)} left` : `${fmtWhole(-x.left)} over`}</span>${x.pct > 1 ? '<span class="status bad">Over budget</span>' : x.pct >= 0.9 ? '<span class="status mid">Nearly used</span>' : ''}</div></a></li>`).join('')}</ul>
        <button class="wide" data-act="budgetNew">＋ Add a budget</button>
      </section>
      <a class="card link-card" href="#/costs"><span><b>Costs from my last 12 months</b><small>A year's costs line by line, carried forward to age 90</small></span><span class="chev">›</span></a>`;
  } });

  // ---------------- cost plan: a year's costs from the last 12 months, projected to age 90
  const costCfg = () => L().settings?.costPlan || {};
  const saveCost = (key, patch) => {
    const c = costCfg(), lines = { ...(c.lines || {}) };
    lines[key] = { ...(lines[key] || {}), ...patch };
    api.store.apply({ type: 'setSettings', settings: { costPlan: { ...c, lines } }, noUndo: true, noAudit: true });
  };
  api.views.costs = () => {
    const l = L(), today = todayISO(), lines = costLines(l, today, costCfg());
    const on = lines.filter((x) => !x.off), annual = on.reduce((t, x) => t + x.annual, 0);
    const pct = (r) => String(+r.toFixed(2));
    const how = (x) => x.monthly ? `${fmtWhole(x.perMonth)} a month · average of ${x.months} month${x.months === 1 ? '' : 's'} × 12` : `${fmtWhole(x.total)} in the last 12 months · not monthly`;
    const row = (x) => `<li class="cost-row${x.off ? ' off' : ''}">
      <label class="cost-on"><input type="checkbox" data-on="change" data-act="costOff" data-k="${esc(x.key)}" ${x.off ? '' : 'checked'} aria-label="Include ${esc(x.name)}"></label>
      <span class="cost-name"><b>${esc(x.name)}</b><small>${x.kind === 'account' ? 'Paid into this account, one line · ' : ''}${how(x)}</small></span>
      <span class="cost-amt"><label class="cost-val">£<input inputmode="decimal" data-on="change" data-act="costAmt" data-k="${esc(x.key)}" value="${Math.round(x.annual / 100)}" aria-label="A year for ${esc(x.name)}"></label>${x.edited ? `<small class="cost-edited">Your figure (was ${fmtWhole(x.calc)}) <a href="#" data-act="costReset" data-k="${esc(x.key)}">Reset</a></small>` : ''}<label class="cost-rate"><input inputmode="decimal" data-on="change" data-act="costRate" data-k="${esc(x.key)}" value="${pct(x.rate)}" aria-label="Yearly increase for ${esc(x.name)}">% a year</label></span></li>`;
    const big = lines.filter((x) => x.annual >= 10000), small = lines.filter((x) => x.annual < 10000);
    const dob = l.settings?.dob;
    const proj = dob && !/^\d{4}$/.test(String(dob)) ? costProjection(lines, dob, today) : null;
    return `<header><a href="#/reports/budgets" class="back">‹ Budgets</a><a class="link" href="#/help/planning">Help</a></header>
      <h1 class="pad">Costs from my last 12 months</h1>
      <section class="hero slim-hero"><div class="hero-label">A year, at today's prices</div><div class="hero-value">${fmtWhole(annual)}</div><div class="hero-sub">${fmtWhole(Math.round(annual / 12))} a month · ${on.length} of ${lines.length} lines included</div></section>
      <section class="card"><p class="small">Each payee you pay from your current and savings accounts, from the start of ${monthLabel(new Date(Date.UTC(+today.slice(0, 4), +today.slice(5, 7) - 12, 1)).toISOString().slice(0, 7))}. Monthly payments are averaged over the months they were paid and multiplied by 12; anything else counts as paid. Credit cards and BBVA are one line each, what you paid into them, so their own spending isn't counted twice. Untick one-offs, and change any amount or yearly increase; your changes are kept each time you come back.</p></section>
      ${lines.length ? `<section class="card"><ul class="cost-list">${big.map(row).join('')}</ul>
        ${small.length ? `<details class="cost-small"><summary>${small.length} smaller line${small.length === 1 ? '' : 's'}, under £100 a year (${fmtWhole(small.filter((x) => !x.off).reduce((t, x) => t + x.annual, 0))})</summary><ul class="cost-list">${small.map(row).join('')}</ul></details>` : ''}
        <div class="cost-total"><span>Annual total</span><b>${fmtWhole(annual)}</b></div>
        <div class="cost-total"><span>Monthly total</span><b>${fmtWhole(Math.round(annual / 12))}</b></div></section>` : '<section class="card"><p class="small">No spending from your current or savings accounts in the last 12 months yet.</p></section>'}
      ${lines.length ? (proj ? `<section class="card"><h2>To age 90</h2><p class="small">Each line goes up by its own yearly increase. The first row is the coming 12 months.</p>
        <table class="cost-proj"><thead><tr><th>Age</th><th>Year</th><th>A year</th><th>A month</th></tr></thead><tbody>${proj.map((r) => `<tr><td>${r.age}</td><td>${r.year}</td><td>${fmtWhole(r.annual)}</td><td>${fmtWhole(r.monthly)}</td></tr>`).join('')}</tbody>
        <tfoot><tr><td colspan="2">In all, to age 90</td><td>${fmtWhole(proj.reduce((t, r) => t + r.annual, 0))}</td><td></td></tr></tfoot></table></section>`
        : `<section class="card"><h2>To age 90</h2><p class="small">Add your date of birth to see your costs year by year to age 90.</p><label class="inline-field"><span>Date of birth</span><input type="date" data-on="change" data-act="costDob"></label></section>`) : ''}
      <p class="pad small"><a href="#" data-act="budgetSuggest">Or make monthly budgets by group from the last 12 months</a></p>`;
  };
  actions.costAmt = (el) => { const v = parseMoney(el.value); if (v != null && v >= 0) saveCost(el.dataset.k, { amount: Math.round(v) }); else api.render(); };
  actions.costReset = (el, e) => { e?.preventDefault?.(); saveCost(el.dataset.k, { amount: null }); };
  actions.costOff = (el) => saveCost(el.dataset.k, { off: !el.checked });
  actions.costRate = (el) => { const v = parseFloat(String(el.value).replace('%', '')); if (Number.isFinite(v) && v > -20 && v < 50) saveCost(el.dataset.k, { rate: v }); else api.render(); };
  actions.costDob = (el) => { if (el.value) api.store.apply({ type: 'setSettings', settings: { dob: el.value }, noUndo: true }); };
  actions.budgetMonth = (el) => { sessionStorage.setItem('budgetMonth', el.dataset.v); api.render(); };
  actions.budgetYtd = (el) => { sessionStorage.setItem('budgetYtd', el.dataset.v); api.render(); };
  actions.budgetSuggest = (el, e) => {
    e?.preventDefault?.();
    const sug = suggestBudgets(L(), todayISO());
    if (!sug.length) { alert('There isn’t enough categorised spending in the last 12 months to suggest budgets.'); return; }
    const wrap = api.modal('Suggested budgets', `<form class="form"><p class="small">Monthly averages over the last 12 months, rounded up to £5. Untick any you don't want and adjust the amounts.</p>
      ${sug.map((x, i) => `<div class="sug-row"><label class="check"><input type="checkbox" data-i="${i}" checked> ${esc(x.target.slice(6))}</label><input inputmode="decimal" data-amt="${i}" value="${(x.amount / 100).toFixed(0)}"></div>`).join('')}
      <div class="buttons"><button class="primary">Create budgets</button></div></form>`);
    const form = $('form', wrap);
    form.addEventListener('submit', (e) => {
      e.preventDefault();
      const ops = sug.map((x, i) => ($(`[data-i="${i}"]`, form).checked ? { type: 'upsertBudget', budget: { id: uid('b'), target: x.target, amount: parseMoney($(`[data-amt="${i}"]`, form).value) || x.amount } } : null)).filter(Boolean);
      if (ops.length) api.store.apply(...ops);
      api.closeModal();
    });
  };
  function budgetForm(b, isNew) {
    const l = L();
    const groups = [...new Set(l.categories.map((c) => c.name.split(':')[0].trim()))].sort();
    const wrap = api.modal(isNew ? 'New budget' : 'Edit budget', `<form class="form">
      <label><span>For</span><select name="target" required><optgroup label="Groups">${groups.map((g) => `<option value="group:${esc(g)}" ${b.target === 'group:' + g ? 'selected' : ''}>${esc(g)} (all)</option>`).join('')}</optgroup>
        <optgroup label="Categories">${l.categories.map((c) => `<option value="${c.id}" ${b.target === c.id ? 'selected' : ''}>${esc(c.name)}</option>`).join('')}</optgroup></select></label>
      <label class="big"><span class="cur-sym">£</span><input name="amount" inputmode="decimal" required value="${b.amount ? (b.amount / 100).toFixed(2) : ''}" placeholder="Per month"></label>
      ${isNew ? '' : `<p><a href="#/cat/${encodeURIComponent(budgetLabel(l, b).split(':')[0].trim())}">See the spending behind this budget</a></p>`}
      <div class="buttons">${isNew ? '' : '<button type="button" class="danger" data-del>Delete</button>'}<button class="primary">Save</button></div></form>`);
    const form = $('form', wrap);
    $('[data-del]', form)?.addEventListener('click', () => { api.store.apply({ type: 'deleteBudget', id: b.id }); api.closeModal(); });
    form.addEventListener('submit', (e) => { e.preventDefault(); const amt = parseMoney(form.amount.value); if (!amt) return; api.store.apply({ type: 'upsertBudget', budget: { ...b, target: form.target.value, amount: Math.abs(amt) } }); api.closeModal(); });
  }
  actions.budgetNew = () => budgetForm({ id: uid('b'), target: '', amount: 0 }, true);
  actions.budgetEdit = (el) => budgetForm({ ...L().budgets.find((b) => b.id === el.dataset.id) }, false);
  api.notices.push(() => {
    const l = L(); if (!l.budgets.length) return '';
    const today = todayISO();
    const over = budgetStatus(l, today.slice(0, 7) + '-01', today).filter((x) => x.pct > 1);
    return over.length ? `<a class="notice" href="#/reports/budgets"><b>Over budget this month: ${over.map((x) => esc(x.label)).join(', ')}</b><span>Budgets</span></a>` : '';
  });

  // ---------------- planning: forecast, goals, retirement
  api.reportTabs.push({ id: 'plan', label: 'Planning', render: () => `${forecastCard()}${goalsCard()}${retireCard()}` });

  function forecastCard() {
    const l = L(), today = todayISO();
    const m = +(sessionStorage.getItem('fcMonths') || 6);
    const f = forecast(l, today, m);
    const pts = f.points;
    return `<section class="card report"><div class="report-head"><h2>Cash forecast</h2>
        <div class="seg small">${[3, 6, 12].map((x) => `<button class="${x === m ? 'on' : ''}" data-act="fcMonths" data-v="${x}">${x}M</button>`).join('')}</div></div>
      <div class="stat-row"><div><span>Today</span><b>${fmtWhole(f.start)}</b></div><div><span>Lowest</span><b class="${f.lowest.value < 0 ? 'neg' : ''}">${fmtWhole(f.lowest.value)}</b><small class="small">${fmtDate(f.lowest.date)}</small></div><div><span>In ${m} months</span><b>${fmtWhole(f.end)}</b></div></div>
      ${api.chart((h) => multiLine(h, pts.map((p) => fmtDate(p.date).replace(/ \d{4}$/, '')), [{ name: 'Cash', color: 'var(--series-line)', values: pts.map((p) => p.value) }], { tips: pts.map((p) => 'Week to ' + fmtDate(p.date)) }))}
      <p class="foot">Current, savings, cash and credit card accounts together, moved forward by your scheduled payments and anything already entered with a future date. Spending you haven't scheduled isn't included.</p></section>`;
  }
  actions.fcMonths = (el) => { sessionStorage.setItem('fcMonths', el.dataset.v); api.render(); };

  function goalsCard() {
    const l = L(), today = todayISO();
    const gs = l.goals.map((g) => goalStatus(l, g, today));
    return `<section class="card report"><div class="report-head"><h2>Savings goals</h2><button class="link" data-act="goalNew">＋ Add</button></div>
      ${gs.length ? `<ul class="budgets">${gs.map((x) => `<li><a href="#" data-act="goalEdit" data-id="${x.goal.id}">
        <div class="b-top"><span>${esc(x.goal.name)}</span><span><b>${fmtWhole(x.saved)}</b> of ${fmtWhole(x.goal.target)}</span></div>
        <div class="meter-track"><span class="meter-fill ${x.done ? 'ok' : ''}" style="width:${(x.pct * 100).toFixed(1)}%"></span></div>
        <div class="meter-foot"><span>${x.done ? 'Reached' : `${fmtWhole(x.left)} to go`}</span><span>${x.goal.date ? (x.done ? fmtDate(x.goal.date) : x.perMonth ? `${fmtWhole(x.perMonth)} a month to ${fmtDate(x.goal.date)}` : 'Date passed') : ''}</span></div>
        ${x.done ? '' : paceLine(goalPace(l, x.goal, today))}</a></li>`).join('')}</ul>`
        : '<p class="small">Save towards something specific, such as a car, a holiday or a house deposit. Link the accounts you\'re saving in, and the app tracks progress and how much you need to put away each month.</p>'}
    </section>`;
  }
  function paceLine(p) {
    if (p.perMonth <= 0) return '<div class="meter-foot pace"><span class="neg">Not growing over the last 6 months</span></div>';
    return `<div class="meter-foot pace"><span>Saving about ${fmtWhole(p.perMonth)} a month</span><span class="${p.onTrack ? 'pos' : 'neg'}">${p.onTrack ? 'On track' : 'Behind'}: there by ${fmtDate(p.eta)}</span></div>`;
  }
  function goalForm(g, isNew) {
    const l = L();
    const wrap = api.modal(isNew ? 'New goal' : 'Edit goal', `<form class="form">
      <label><span>Name</span><input name="name" required value="${esc(g.name || '')}" placeholder="e.g. New car"></label>
      <label><span>Target £</span><input name="target" inputmode="decimal" required value="${g.target ? (g.target / 100).toFixed(2) : ''}"></label>
      <label><span>By (optional)</span><input type="date" name="date" value="${esc(g.date || '')}"></label>
      <fieldset class="acct-pick"><legend>Saving in these accounts</legend>${l.accounts.filter((a) => !a.closed).map((a) => `<label class="check"><input type="checkbox" value="${a.id}" ${(g.accounts || []).includes(a.id) ? 'checked' : ''}> ${esc(a.name)}</label>`).join('')}</fieldset>
      <label><span>Also saved elsewhere £ (optional)</span><input name="extra" inputmode="decimal" value="${g.extra ? (g.extra / 100).toFixed(2) : ''}"></label>
      <div class="buttons">${isNew ? '' : '<button type="button" class="danger" data-del>Delete</button>'}<button class="primary">Save</button></div></form>`);
    const form = $('form', wrap);
    $('[data-del]', form)?.addEventListener('click', () => { api.store.apply({ type: 'deleteGoal', id: g.id }); api.closeModal(); });
    form.addEventListener('submit', (e) => {
      e.preventDefault();
      api.store.apply({ type: 'upsertGoal', goal: { ...g, name: form.name.value.trim(), target: Math.abs(parseMoney(form.target.value) || 0), date: form.date.value || null, accounts: $$('.acct-pick input:checked', form).map((i) => i.value), extra: parseMoney(form.extra.value) || 0 } });
      api.closeModal();
    });
  }
  actions.goalNew = () => goalForm({ id: uid('g'), accounts: [] }, true);
  actions.goalEdit = (el) => goalForm({ ...L().goals.find((g) => g.id === el.dataset.id) }, false);

  // Retirement is worked out in one place: Pensions › Income. This card points there.
  function retireCard() {
    const l = L();
    const P = l.settings?.dob ? incomePlan(l, todayISO(), l.settings.dob) : null;
    const first = P && !P.needDob ? P.rows[0] : null;
    return `<section class="card report"><div class="report-head"><h2>Retirement</h2><a class="link" href="#/pensions/income">Open</a></div>
      ${first ? `<p>From age ${first.age}, about <b>${fmt(Math.round(first.gross / 100) * 100).replace(/\.00$/, '')}</b> a year before tax, in today's money.</p>` : '<p class="small">Add your pensions and date of birth to see your retirement income.</p>'}
      <p class="small">Your retirement income, pots, final salary schemes and State Pension are worked out on the Pensions tab.</p></section>`;
  }
}
