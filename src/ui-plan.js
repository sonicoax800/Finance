// Budgets, forecast, goals and retirement planner (Reports tabs).
import { uid, fmt, fmtDate, todayISO, parseMoney, accountById, currencyOf, toBase, categoryName, monthsBetween } from './ledger.js';
import { goalPace } from './insights.js';
import { budgetStatus, budgetLabel, suggestBudgets, forecast, goalStatus, retirementDefaults, retirementPlan, FULL_STATE_PENSION, LSA } from './plan.js';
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
        <div class="btn-row"><button class="primary" data-act="budgetSuggest">Suggest from my last 12 months</button><button data-act="budgetNew">Add a budget</button></div></section>`;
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
        <div class="stat-row"><div><span>Budgeted</span><b>${fmt(tot.limit)}</b></div><div><span>Spent</span><b>${fmt(tot.spent)}</b></div><div><span>${tot.limit - tot.spent >= 0 ? 'Left' : 'Over'}</span><b class="${tot.limit - tot.spent < 0 ? 'neg' : 'pos'}">${fmt(Math.abs(tot.limit - tot.spent))}</b></div></div>
        ${dayFrac ? `<p class="foot">${Math.round(dayFrac * 100)}% of the month has gone. The marker on each bar shows where spending would be if it were even through the month.</p>` : ''}
        <ul class="budgets">${st.map((x) => `<li><a href="#" data-act="budgetEdit" data-id="${x.budget.id}">
          <div class="b-top"><span>${esc(x.label)}</span><span><b>${fmt(x.spent)}</b> of ${fmt(x.limit)}</span></div>
          <div class="meter-track"><span class="meter-fill ${statusOf(x.pct)}" style="width:${Math.min(100, x.pct * 100).toFixed(1)}%"></span>${dayFrac ? `<i class="pace" style="left:${(dayFrac * 100).toFixed(1)}%"></i>` : ''}</div>
          <div class="meter-foot"><span>${x.left >= 0 ? `${fmt(x.left)} left` : `${fmt(-x.left)} over`}</span>${x.pct > 1 ? '<span class="status bad">Over budget</span>' : x.pct >= 0.9 ? '<span class="status mid">Nearly used</span>' : ''}</div></a></li>`).join('')}</ul>
        <button class="wide" data-act="budgetNew">＋ Add a budget</button>
      </section>`;
  } });
  actions.budgetMonth = (el) => { sessionStorage.setItem('budgetMonth', el.dataset.v); api.render(); };
  actions.budgetYtd = (el) => { sessionStorage.setItem('budgetYtd', el.dataset.v); api.render(); };
  actions.budgetSuggest = () => {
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
      <div class="stat-row"><div><span>Today</span><b>${fmt(f.start)}</b></div><div><span>Lowest</span><b class="${f.lowest.value < 0 ? 'neg' : ''}">${fmt(f.lowest.value)}</b><small class="small">${fmtDate(f.lowest.date)}</small></div><div><span>In ${m} months</span><b>${fmt(f.end)}</b></div></div>
      ${api.chart((h) => multiLine(h, pts.map((p) => fmtDate(p.date).replace(/ \d{4}$/, '')), [{ name: 'Cash', color: 'var(--series-line)', values: pts.map((p) => p.value) }], { tips: pts.map((p) => 'Week to ' + fmtDate(p.date)) }))}
      <p class="foot">Current, savings, cash and credit card accounts together, moved forward by your scheduled payments and anything already entered with a future date. Spending you haven't scheduled isn't included.</p></section>`;
  }
  actions.fcMonths = (el) => { sessionStorage.setItem('fcMonths', el.dataset.v); api.render(); };

  function goalsCard() {
    const l = L(), today = todayISO();
    const gs = l.goals.map((g) => goalStatus(l, g, today));
    return `<section class="card report"><div class="report-head"><h2>Savings goals</h2><button class="link" data-act="goalNew">＋ Add</button></div>
      ${gs.length ? `<ul class="budgets">${gs.map((x) => `<li><a href="#" data-act="goalEdit" data-id="${x.goal.id}">
        <div class="b-top"><span>${esc(x.goal.name)}</span><span><b>${fmt(x.saved)}</b> of ${fmt(x.goal.target)}</span></div>
        <div class="meter-track"><span class="meter-fill ${x.done ? 'ok' : ''}" style="width:${(x.pct * 100).toFixed(1)}%"></span></div>
        <div class="meter-foot"><span>${x.done ? 'Reached' : `${fmt(x.left)} to go`}</span><span>${x.goal.date ? (x.done ? fmtDate(x.goal.date) : x.perMonth ? `${fmt(x.perMonth)} a month to ${fmtDate(x.goal.date)}` : 'Date passed') : ''}</span></div>
        ${x.done ? '' : paceLine(goalPace(l, x.goal, today))}</a></li>`).join('')}</ul>`
        : '<p class="small">Save towards something specific, such as a car, a holiday or a house deposit. Link the accounts you\'re saving in, and the app tracks progress and how much you need to put away each month.</p>'}
    </section>`;
  }
  function paceLine(p) {
    if (p.perMonth <= 0) return '<div class="meter-foot pace"><span class="neg">Not growing over the last 6 months</span></div>';
    return `<div class="meter-foot pace"><span>Saving about ${fmt(p.perMonth)} a month</span><span class="${p.onTrack ? 'pos' : 'neg'}">${p.onTrack ? 'On track' : 'Behind'}: there by ${fmtDate(p.eta)}</span></div>`;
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

  function retireCard() {
    const l = L(), today = todayISO();
    const cfg = { ...retirementDefaults(l), ...(l.settings?.retire || {}) };
    const set = !!l.settings?.retire;
    const r = retirementPlan(l, cfg, today);
    const inputs = `<div class="grid">
        <label><span>Year of birth</span><input inputmode="numeric" data-on="change" data-act="rt" data-f="birthYear" value="${cfg.birthYear}"></label>
        <label><span>Retire at age</span><input inputmode="numeric" data-on="change" data-act="rt" data-f="retireAge" value="${cfg.retireAge}"></label>
        <label><span>State pension age</span><input inputmode="numeric" data-on="change" data-act="rt" data-f="spa" value="${cfg.spa}"></label>
        <label><span>State pension £ a year</span><input inputmode="decimal" data-on="change" data-act="rt" data-f="statePension" data-money="1" value="${(cfg.statePension / 100).toFixed(0)}"></label>
        <label><span>Paying in £ a month</span><input inputmode="decimal" data-on="change" data-act="rt" data-f="monthly" data-money="1" value="${(cfg.monthly / 100).toFixed(0)}"></label>
        <label><span>Growth above inflation %</span><input inputmode="decimal" data-on="change" data-act="rt" data-f="growth" value="${cfg.growth}"></label>
        <label><span>Income lasts until age</span><input inputmode="numeric" data-on="change" data-act="rt" data-f="endAge" value="${cfg.endAge}"></label>
        <label class="check rt-lump"><input type="checkbox" data-act="rtLump" ${cfg.lumpSum ? 'checked' : ''}> Take 25% tax-free cash</label>
      </div>
      <details><summary>Accounts included (${cfg.accounts.length})</summary><div class="acct-pick">${l.accounts.filter((a) => !a.closed).map((a) => `<label class="check"><input type="checkbox" data-act="rtAcct" value="${a.id}" ${cfg.accounts.includes(a.id) ? 'checked' : ''}> ${esc(a.name)}</label>`).join('')}</div></details>`;
    const pts = r.series;
    return `<section class="card report"><div class="report-head"><h2>Retirement</h2></div>
      ${!set ? '<p class="small">Fill in your details below. The figures are in today\'s money, so a 4% growth rate means 4% more than inflation.</p>' : ''}
      <div class="stat-row"><div><span>Pot today</span><b>${fmt(r.potNow)}</b></div><div><span>At ${cfg.retireAge}</span><b>${fmt(r.atRetire)}</b></div>${cfg.lumpSum ? `<div><span>Tax-free cash</span><b>${fmt(r.lump)}</b></div>` : ''}</div>
      <div class="stat-row"><div><span>Income from your pots</span><b>${fmt(r.income)}</b><small class="small">a year</small></div><div><span>From ${cfg.spa}, with state pension</span><b>${fmt(r.totalAfterSpa)}</b><small class="small">a year</small></div></div>
      ${r.runOut ? `<p class="notice-inline">At this level your pots run out at age ${r.runOut}.</p>` : ''}
      ${pts.length > 1 ? api.chart((h) => multiLine(h, pts.map((p) => String(p.age)), [{ name: 'Pots', color: 'var(--series-in)', values: pts.map((p) => p.pot) }], { tips: pts.map((p) => `Age ${p.age}${p.phase === 'drawing' ? ' (drawing income)' : ''}`) })) : ''}
      ${inputs}
      <p class="foot">A rough guide, not advice. It grows today's value of the chosen accounts and your monthly payments at a steady rate, then pays a level income (before tax) that runs the pots down by the age you choose. Tax-free cash is capped at the ${fmt(LSA)} lump sum allowance. The full new state pension is ${fmt(FULL_STATE_PENSION)} a year in 2026/27; check yours at gov.uk/check-state-pension. Income from pensions is taxable.</p>
    </section>`;
  }
  const saveRetire = (patch) => {
    const l = L();
    api.store.apply({ type: 'setSettings', settings: { retire: { ...retirementDefaults(l), ...(l.settings?.retire || {}), ...patch } } });
  };
  actions.rt = (el) => {
    const v = el.dataset.money ? Math.round(parseFloat(el.value || '0') * 100) : parseFloat(el.value);
    if (Number.isFinite(v)) saveRetire({ [el.dataset.f]: v });
  };
  actions.rtLump = (el) => saveRetire({ lumpSum: el.checked });
  actions.rtAcct = () => saveRetire({ accounts: $$('[data-act=rtAcct]:checked').map((i) => i.value) });
}
