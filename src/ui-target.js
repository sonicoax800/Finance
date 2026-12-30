// Retirement › Plan › Your income plan: five screens.
//   #/target          the plan worked out, step by step, and ways to fill a gap
//   #/target/periods  how it changes when each income starts, and each pot to the end
//   #/target/order    the order, and each pot or account
//   #/target/take     what can I take, leaving an amount at the end
//   #/target/left     your costs plan against this income, and what's left each month
import { fmt, fmtDate, todayISO, parseMoney, taxYearOf } from './ledger.js';
import { targetPlan, targetSettings, periods, suggestions, maxTake, POT_MODES, ACCT_MODES, ROLES, ISA_LIMIT, tyLabel, STRESS, stressTests, estateAtEnd, isasFirst, thisYear, reviewYear, snapshotFor, planCSV, taxSteps } from './target.js';

const C = { db: '#2a6fd0', state: '#8b6fd6', free: '#7fd1b4' };
const SRC_COLORS = ['#13a37a', '#e3a72f', '#e0743a', '#5d8a99', '#c2549d', '#7a8f2e'];

export function installTarget(api) {
  const { esc, actions, views } = api;
  const L = () => api.L;
  const gbp = (p) => '£' + Math.round((p || 0) / 100).toLocaleString('en-GB');
  const short = (p) => { const v = Math.round((p || 0) / 100); return Math.abs(v) >= 1e6 ? `£${(v / 1e6).toFixed(1)}m` : Math.abs(v) >= 1e4 ? `£${Math.round(v / 1000)}k` : `£${v.toLocaleString('en-GB')}`; };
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
  const head = (title, sub, back = '#/target', backLabel = 'Plan') => `<header><a href="${back}" class="back">‹ ${backLabel}</a><a class="link" href="#/help/pensions">Help</a></header><h1 class="pad">${title}</h1>`;
  const intro = (t) => `<p class="pad small ip-intro">${t}</p>`;
  const growthWords = (T) => (T.cfg.growth.mode === 'fixed' ? 'staying the same each year' : T.cfg.growth.mode === 'costs' ? `rising ${T.growth.toFixed(1)}% a year, with your costs` : T.cfg.growth.mode === 'pct' ? `rising ${T.growth}% a year` : `rising with inflation, ${T.inflation}% a year`);
  const plan = () => { const dob = dobOf(); return dob ? targetPlan(L(), todayISO(), dob) : null; };
  // colours: final salary, State Pension, then each source in order, then the tax-free part
  const colorsFor = (T) => { const m = { ...C }; T.srcs.forEach((s, i) => { m[s.id] = SRC_COLORS[i % SRC_COLORS.length]; }); return m; };
  const perMonth = (r, v) => Math.round(v / 12 / (r.frac || 1)); // a month in that year's money
  const today$ = (r, v) => Math.round(v / r.k);                   // in today's money
  const showRow = (T) => T.rows.find((r) => r.frac > 0.99) || T.rows[0];
  // the parts of one year's income after tax, for the bars and the steps
  const partsOf = (T, r) => {
    const out = [];
    if (r.after.db) out.push({ id: 'db', name: T.finals.filter((x) => x.amount).length > 1 ? 'Final salary pensions' : 'Final salary pension', v: r.after.db });
    if (r.after.state) out.push({ id: 'state', name: 'State Pension', v: r.after.state });
    for (const s of T.srcs) if (r.after[s.id]) out.push({ id: s.id, s, name: s.a.name, v: r.after[s.id] });
    return out;
  };
  const bar = (T, r, h = 22) => {
    const cols = colorsFor(T), parts = partsOf(T, r), max = Math.max(r.target, r.net) || 1;
    return `<div class="ip-bar" style="height:${h}px" role="img" aria-label="${parts.map((p) => `${esc(p.name)} ${gbp(perMonth(r, p.v))}`).join(', ')}">${parts.map((p) => `<i style="width:${(p.v / max * 100).toFixed(1)}%;background:${cols[p.id]}"></i>`).join('')}${r.target > r.net ? `<i class="ip-gap" style="width:${((r.target - r.net) / max * 100).toFixed(1)}%"></i>` : ''}</div>`;
  };

  api.targetCard = () => {
    const T = plan(); if (!T || T.needDob || !T.rows.length) return '';
    const msg = T.firstShort ? `Short from ${T.firstShort.label}` : `Met every year to ${T.rows[T.rows.length - 1].label}`;
    return `<a class="card link-card target-link" href="#/target"><span><b>Your income plan: ${gbp(T.cfg.monthly)} a month after tax</b><small>${msg}${T.higher.length ? ` · 40% tax in ${T.higher.length} year${T.higher.length === 1 ? '' : 's'}` : ''}. Worked out step by step, with what you can take and what's left each month.</small></span><span class="chev">›</span></a>`;
  };

  // the income plan at the top of Retirement › Plan
  // one line for the home screen: the target, this tax year, and the chance it lasts
  api.targetLine = () => {
    const T = plan();
    if (!T || T.needDob || !T.rows.length) return '';
    if (!L().settings?.penTarget) return `<a class="card link-card" href="#/target"><span><b>Your income plan</b><small>Set it up: three questions</small></span><span class="chev">›</span></a>`;
    const y = taxYearOf(todayISO()), r = T.rows.find((x) => x.y === y), O = api.oddsNow ? api.oddsNow() : null;
    const status = !r ? `Starts ${fmtDate(T.start)}` : r.diff < -1200 ? `${gbp(-r.diff)} short this tax year` : 'On track this tax year';
    return `<a class="card link-card gl-plan" href="#/target"><span><b>Income plan: ${gbp(T.cfg.monthly)} a month</b><small>${status}${O ? ` · lasts in ${O.pct}% of futures` : ''}</small></span><span class="chev">›</span></a>`;
  };
  api.targetSummary = () => {
    const T = plan(); if (!T || T.needDob) return '';
    if (!T.rows.length) return api.targetCard();
    const r = showRow(T);
    const msg = T.firstShort ? `<p class="bill-warn">Short from ${T.firstShort.label}. <a href="#/target">See ways to fill it</a>.</p>` : `<p class="bill-ok">✓ Met every year to ${T.rows[T.rows.length - 1].label}${T.higher.length ? '' : ', no 40% tax'}.</p>`;
    return `<section class="card ip-summary"><div class="ip-ph"><b>Your income plan</b><span>${r.label}</span></div>
      <p class="ip-sumline"><b>${gbp(perMonth(r, r.net))}</b> a month after tax · target ${gbp(perMonth(r, r.target))}</p>
      ${bar(T, r, 16)}${msg}
      ${(() => { const R = reviewYear(L(), todayISO(), T); return R.due && todayISO() >= `${R.y}-04-06` && T.start <= todayISO() ? `<p class="od-note warn">Your 6 April review for ${R.label} is due. <a href="#/target/review">Do it now</a>.</p>` : ''; })()}
      <div class="ip-sumnav"><a class="btn primary" href="#/target">Open my plan</a><a class="btn" href="#/target/take">What can I take?</a><a class="btn" href="#/odds">Will it last?</a></div></section>`;
  };

  // ---------------- 1. the plan, worked out
  api.reviewLink = (T0) => {
    const T = T0 || plan();
    if (!T || T.needDob || !T.rows.length || !L().settings?.penTarget) return '';
    const R = reviewYear(L(), todayISO(), T);
    return `<a class="card link-card${R.due ? ' rv-due' : ''}" href="#/target/review"><span><b>Your 6 April review</b><small>${R.done ? `Saved for ${R.label}` : R.due ? `Due for ${R.label}: how last year went, and this year's plan` : 'How each year went against the plan'}</small></span><span class="chev">›</span></a>`;
  };
  views.target = (arg) => {
    if (arg === 'periods') return periodsView();
    if (arg === 'order') return orderView();
    if (arg === 'take') return takeView();
    if (arg === 'left') return leftView();
    if (arg === 'compare') return compareView();
    if (arg === 'report') return reportView();
    if (arg === 'review') return reviewView();
    if (arg === 'check') return checkView();
    if (arg === 'score') return api.scoreView();
    if (arg === 'standards') return api.standardsView();
    const T = plan();
    if (!T || T.needDob) return `${api.retireTabs('plan')}<section class="card"><p class="small">Add your date of birth on Retirement › Pensions first.</p></section>`;
    if (!T.rows.length) return `${api.retireTabs('plan')}<section class="card"><p class="small">Your plan's end age has already passed. Change it under <a href="#/target/order">Change the order or a pot</a>.</p></section>`;
    if (!L().settings?.penTarget || arg === 'guide') return guideView(T);
    const r = showRow(T), cols = colorsFor(T), c = T.cfg;
    const P = periods(T);
    const shortP = P.find((p) => p.short.length);
    const status = T.firstShort
      ? `<p class="bill-warn">${T.firstShort === T.rows[0] ? 'Short of your target' : `Met until ${tyLabel(T.firstShort.y - 1)}, then short`} from ${T.firstShort.label}, by up to ${gbp(Math.max(...T.short.map((x) => perMonth(x, today$(x, -x.diff)))))} a month in today's money. <a href="#/target/periods">See how it changes</a>.</p>`
      : `<p class="bill-ok">✓ Met every year from ${T.rows[0].label} to ${T.rows[T.rows.length - 1].label}${T.higher.length ? '' : ', with no 40% tax'}.</p>`;
    const higher = T.higher.length ? `<p class="bill-warn">Some income is taxed at 40% in ${T.higher.length} year${T.higher.length === 1 ? '' : 's'}, from ${T.higher[0].label}.</p>` : '';
    // the steps for the year shown
    const parts = partsOf(T, r);
    const steps = parts.map((p, i) => {
      let what = '';
      if (p.id === 'db') what = T.finals.filter((x) => x.amount).map((x) => `${esc(x.a.name)}: ${gbp(x.amount)} a year from ${fmtDate(x.from)}`).join('. ') + '. Your personal allowance is used here first.';
      else if (p.id === 'state') what = `From ${fmtDate(T.states[0]?.from)}.`;
      else {
        const s = p.s, x = r.per[s.id];
        if (s.kind === 'pot') what = `Crystallise <b>${gbp(x.cash)}</b> this year${s.how === 'line' && s.capped ? ', the most before 40% tax' : ''}: ${gbp(x.free)} tax-free, ${gbp(x.cash - x.free)} taxed.`;
        else if (x.interest === x.cash) what = `${gbp(x.cash)} of its ${gbp(Math.round(r.open[s.id] * s.growth / 100 * r.frac))} interest; the rest stays in. Tax-free.`;
        else if (s.gia) what = `${gbp(x.cash)} of its money; ${r.gains ? `about ${gbp(r.gains)} of gains, taxed over the £3,000 exemption` : 'no taxable gain'}.`;
        else what = `${gbp(x.cash)} of its money, tax-free.`;
      }
      return `<li class="ip-step"><span class="ip-num" style="background:${cols[p.id]}">${i + 1}</span><span class="ip-what"><b>${esc(p.name)}</b><small>${what}</small></span><span class="ip-amt"><b>${gbp(perMonth(r, p.v))}</b><small>a month</small></span></li>`;
    }).join('');
    const sugg = T.firstShort ? suggestions(L(), todayISO(), dobOf(), T) : [];
    sessionStorage.setItem('tgSugg', JSON.stringify(sugg.map((x) => x.over)));
    const kept = T.srcs.filter((s) => s.role !== 'use' || !s.used);
    return `${api.retireTabs('plan')}${api.coupleLine ? api.coupleLine() : ''}${api.scoreCard ? api.scoreCard() : ''}
      <section class="card ip-target">
        <label class="ip-amount"><span>You want, each month after tax</span><span class="tg-amt">£<input inputmode="decimal" data-on="change" data-act="tgMonthly" value="${Math.round(c.monthly / 100)}" aria-label="Your target each month after tax"></span></label>
        <p class="small">In today's money, ${growthWords(T)}. Starts <input type="date" class="tg-date" data-on="change" data-act="tgStartDate" value="${T.start}" aria-label="Start date">.${c.shape.kind === 'step' ? ` From age ${c.shape.age}: ${gbp(c.shape.later)} a month.` : ''}</p>
        <p class="ip-yr">${r.label}${r === T.rows[0] ? '' : ', your first full year'}</p>
        ${bar(T, r, 26)}
        <div class="ip-scale"><span>${gbp(perMonth(r, r.net))} a month after tax</span><span>Target ${gbp(perMonth(r, r.target))}</span></div>
        ${status}${higher}
      </section>
      <h2 class="pad ip-h">How it's worked out</h2>
      <p class="pad small">Your guaranteed income first, then each pot or account in <a href="#/target/order">your order</a>, just enough to reach your target. Amounts are ${r.label}, a month after tax, in that year's money.</p>
      <section class="card ip-steps"><ol class="ip-list">${steps}</ol>
        <div class="ip-total"><span>You get</span><b>${gbp(perMonth(r, r.net))}</b></div>
        <p class="foot">Tax for the year: ${gbp(r.tax)}${r.savingsIncome ? `, including tax on ${gbp(r.savingsIncome)} of savings interest left in your savings` : ''}. It's shared across the parts in proportion to what's taxed.</p></section>
      ${sugg.length ? `<h2 class="pad ip-h">Ways to fill the gap</h2><p class="pad small">From ${T.firstShort.label}, ${T.short.length} year${T.short.length === 1 ? '' : 's'} in all. Each option changes one thing.</p>
        <div class="ip-opts">${sugg.map((x, i) => `<section class="card ip-opt"><span><b>${esc(x.title)}</b><small>${esc(x.note)} ${x.left ? `Still short in ${x.left} year${x.left === 1 ? '' : 's'}.` : 'Then met every year.'}</small></span><button class="${i === 0 ? 'primary' : ''}" data-act="tgSugg" data-i="${i}">Use this</button></section>`).join('')}</div>` : ''}
      ${kept.length ? `<section class="card"><h3 class="ip-h3">Left untouched</h3><ul class="ip-kept">${kept.map((s) => `<li><span>${esc(s.a.name)}</span><span>${short(s.start)} at the start${s.role === 'suggest' ? ' · offered if short' : s.role === 'off' ? ' · kept' : ''}</span></li>`).join('')}</ul></section>` : ''}
      ${yearCard(T)}
      ${stressCard(T)}
      ${careCard(T)}
      <nav class="ip-nav">
        ${(() => { const R = reviewYear(L(), todayISO(), T); return R.due && !R.done ? api.reviewLink(T) : ''; })()}
        <a class="card link-card ip-primary" href="#/target/take"><span><b>What can I take?</b><small>The most you can spend and still leave an amount at ${T.untilAge}</small></span><span class="chev">›</span></a>
        <a class="card link-card" href="#/target/left"><span><b>What's left each month</b><small>Your costs plan against this income, and what to do with the rest</small></span><span class="chev">›</span></a>
        <a class="card link-card" href="#/target/periods"><span><b>How it changes over time</b><small>Each income as it starts, and your pots to ${T.untilAge}</small></span><span class="chev">›</span></a>
        <a class="card link-card" href="#/oneoffs"><span><b>One-off costs and money in</b><small>${(() => { const c = (cfg().oneOffs || []).length, m = (cfg().moneyIn || []).length; return c || m ? [c ? `${c} cost${c === 1 ? '' : 's'}` : '', m ? `${m} lot${m === 1 ? '' : 's'} of money in` : ''].filter(Boolean).join(', ') + ': ' + [...(cfg().oneOffs || []), ...(cfg().moneyIn || [])].map((o) => esc(o.name)).slice(0, 3).join(', ') : 'A car, a kitchen; selling a property, an inheritance'; })()}</small></span><span class="chev">›</span></a>
        <a class="card link-card" href="#/target/standards"><span><b>How your target compares</b><small>Against the Retirement Living Standards: minimum, moderate and comfortable</small></span><span class="chev">›</span></a>
        <a class="card link-card" href="#/flow"><span><b>Where it comes from, where it goes</b><small>A picture of each year's income, tax and spending</small></span><span class="chev">›</span></a>
        <a class="card link-card" href="#/target/order"><span><b>Change the order or a pot</b><small>Which goes first, how it's taken, growth and charges</small></span><span class="chev">›</span></a>
        <a class="card link-card" href="#/target/compare"><span><b>Saved plans</b><small>Keep versions of your plan and compare them side by side</small></span><span class="chev">›</span></a>
      </nav>
      <p class="pad small">The 6 April review, allowances, tax check and plan report are under <a href="#/retire">Each year</a>.</p>
      <p class="foot pad">A guide, not advice. Tax uses each year's announced rates (savings interest at 24% from April 2027), thresholds frozen to April 2031 and rising with prices after. Tax-free cash stops once your lump sum allowance (${gbp(T.tfcAllowance)} left) is used.</p>`;
  };

  // ---------------- 2. how it changes over time
  function periodsView() {
    const T = plan();
    if (!T || T.needDob || !T.rows.length) return views.target();
    const P = periods(T), cols = colorsFor(T);
    const cards = P.map((p) => {
      const r = p.show, parts = partsOf(T, r);
      const news = p.news.map((st) => `${st.id === 'state' ? 'State Pension' : esc(st.a?.name || 'Final salary pension')} starts on ${fmtDate(st.from)}`);
      if (p.later && p !== P[0] && !P[P.indexOf(p) - 1].later) news.push(`your lower amount, ${gbp(T.cfg.shape.later)} a month in today's money, starts at ${T.cfg.shape.age}`);
      const capped = T.srcs.filter((s) => s.how === 'line' && r.per[s.id] && Math.round(r.open[s.id]) > r.per[s.id].cash && r.over < 100 && r.diff < -1200);
      return `<section class="card ip-period${p.short.length ? ' short' : ''}">
        <div class="ip-ph"><b>${p.first.label}${p.rows.length > 1 ? ` to ${p.last.label}` : ''}</b><span>age ${p.first.age}${p.rows.length > 1 ? `–${p.last.age}` : ''}</span></div>
        ${news.length ? `<p class="small"><b>What changes:</b> ${news.join('; ')}.</p>` : ''}
        ${bar(T, r, 18)}
        <ul class="ip-lines">${parts.map((x) => `<li><span><i style="background:${cols[x.id]}"></i>${esc(x.name)}${x.s?.kind === 'pot' ? `, ${short(r.per[x.s.id].cash)} a year` : ''}</span><span>${gbp(today$(r, perMonth(r, x.v)))}</span></li>`).join('')}</ul>
        ${p.short.length ? `<p class="bill-warn">${gbp(today$(r, perMonth(r, -r.diff)))} a month short${p.short.length < p.rows.length ? ` in ${p.short.length} of these years` : ''}.${capped.length ? ` ${capped.map((s) => esc(s.a.name)).join(' and ')} stops at the 40% line.` : ''} <a href="#/target">See ways to fill it</a>.</p>` : `<p class="ip-met">✓ ${gbp(today$(r, perMonth(r, r.target)))} met</p>`}
        ${p.higher.length ? `<p class="small">Some income taxed at 40% in ${p.higher.length} of these years.</p>` : ''}
      </section>`;
    }).join('');
    const ages = [...new Set([67, 75, T.untilAge].filter((a) => a > T.rows[0].age))];
    const at = (a) => T.rows.find((r) => r.age === a - 1) || T.rows[T.rows.length - 1];
    const trend = (s) => { const v = ages.map((a) => at(a).bal[s.id]); const first = s.start; if (!s.used) return 'Untouched, grows'; if (s.runsOut) return `Used up in ${tyLabel(s.runsOut)}`; return v[v.length - 1] > first ? 'Grows overall' : 'Slowly falls'; };
    return `${head('How it changes over time', '', '#/target', 'Your plan')}
      <div class="ip-periods">${cards}</div>
      <p class="pad small">Your plan only changes when an income starts. Amounts are a month after tax, in today's money.</p>
      <h2 class="pad ip-h">Your pots and savings</h2>
      <p class="pad small">What's in each, in today's money, after what you take, growth and charges.</p>
      <section class="card"><div class="table-wrap"><table class="ip-table"><thead><tr><th></th><th>Start</th>${ages.map((a) => `<th>At ${a}</th>`).join('')}</tr></thead>
        <tbody>${T.srcs.map((s) => `<tr><td><b>${esc(s.a.name)}</b><small>${trend(s)}</small></td><td>${short(s.start)}</td>${ages.map((a) => `<td>${s.runsOut && s.runsOut <= at(a).y ? '—' : short(today$(at(a), at(a).bal[s.id]))}</td>`).join('')}</tr>`).join('')}
        <tr class="ip-sum"><td><b>In all</b></td><td>${short(T.srcs.reduce((t, s) => t + s.start, 0))}</td>${ages.map((a) => `<td>${short(today$(at(a), T.srcs.reduce((t, s) => t + at(a).bal[s.id], 0)))}</td>`).join('')}</tr></tbody></table></div></section>`;
  }

  // ---------------- 3. the order, and each pot or account
  function orderView() {
    const T = plan();
    if (!T || T.needDob || !T.rows.length) return views.target();
    const n = T.srcs.length, savers = T.srcs.filter((s) => s.taxed);
    const row = (s, i) => {
      const modes = s.kind === 'pot' ? POT_MODES : ACCT_MODES;
      const how = `<label class="ip-field"><span>How</span><select data-on="change" data-act="tgHow" data-id="${s.id}">${Object.entries(modes).map(([k, v]) => `<option value="${k}" ${s.how === k ? 'selected' : ''}>${v}</option>`).join('')}</select></label>`;
      const val = s.how === 'pct' ? `<label class="ip-field"><span>% a year</span><input inputmode="decimal" data-on="change" data-act="tgPct" data-id="${s.id}" value="${s.pct || ''}" placeholder="0"></label>`
        : s.how === 'amount' ? `<label class="ip-field"><span>£ a year, today's money</span><input inputmode="decimal" data-on="change" data-act="tgAmount" data-id="${s.id}" value="${Math.round(s.amount / 100) || ''}" placeholder="0"></label>` : '';
      const keep = s.kind !== 'pot' ? `<label class="ip-field"><span>Always keep £</span><input inputmode="decimal" data-on="change" data-act="tgKeep" data-id="${s.id}" value="${Math.round(s.keep / 100) || ''}" placeholder="0"></label>` : '';
      const y0 = T.rows[0].y, dests = T.srcs.filter((x) => x.kind !== 'pot');
      const tfc = s.kind === 'pot' ? `<label class="ip-field"><span>Tax-free cash</span><select data-on="change" data-act="tgTfc" data-id="${s.id}"><option value="each" ${s.tfcWay === 'each' ? 'selected' : ''}>A quarter of each slice</option><option value="lump" ${s.tfcWay === 'lump' ? 'selected' : ''}>Lump sum, rest invested</option><option value="none" ${s.tfcWay === 'none' ? 'selected' : ''}>None: already taken</option></select></label>
        ${s.tfcWay === 'lump' ? `<label class="ip-field"><span>Take it in</span><select data-on="change" data-act="tgLumpYear" data-id="${s.id}">${Array.from({ length: 12 }, (_, j) => y0 + j).map((y) => `<option value="${y}" ${(s.lumpYear ?? y0) === y ? 'selected' : ''}>${tyLabel(y)}</option>`).join('')}</select></label>
          <label class="ip-field"><span>Put it into</span><select data-on="change" data-act="tgLumpTo" data-id="${s.id}"><option value="">Spend it that year</option>${dests.map((x) => `<option value="${x.id}" ${s.lumpTo === x.id ? 'selected' : ''}>${esc(x.a.name)}</option>`).join('')}</select></label>` : ''}
        ${s.tfcWay !== 'none' ? `<label class="ip-field"><span>Already in drawdown £</span><input inputmode="decimal" data-on="change" data-act="tgCrys" data-id="${s.id}" value="${Math.round(s.crysNow / 100) || ''}" placeholder="0"></label>` : ''}` : '';
      const gia = s.gia ? `<label class="ip-field"><span>Paid for what you hold £${s.costGuessed ? ' (guessed: 70%)' : ''}</span><input inputmode="decimal" data-on="change" data-act="tgCost" data-id="${s.id}" value="${s.costNow != null ? Math.round(s.costNow / 100) : ''}" placeholder="${Math.round((s.cost ?? 0) / 100)}"></label>
        <label class="ip-field"><span>Dividends % a year</span><input inputmode="decimal" data-on="change" data-act="tgYield" data-id="${s.id}" value="${s.yield}"></label>` : '';
      const top = s.topUp ? `<label class="ip-field"><span>Add each April from</span><select data-on="change" data-act="tgTopFrom" data-id="${s.id}"><option value="">Nothing</option>${savers.map((x) => `<option value="${x.id}" ${s.topUp.from === x.id ? 'selected' : ''}>${esc(x.a.name)}</option>`).join('')}</select></label>
        ${s.topUp.from ? `<label class="ip-field"><span>£ each April</span><input inputmode="decimal" data-on="change" data-act="tgTopAmt" data-id="${s.id}" value="${Math.round(s.topUp.amount / 100) || ''}" placeholder="20000"></label>` : ''}` : '';
      const res = s.role !== 'use' ? (s.role === 'suggest' ? 'Not used; offered when there\'s a gap.' : 'Kept: not used or offered.')
        : !s.used ? 'Not needed: your target is met before it.' : `${gbp(s.taken)} taken over the plan${s.kind === 'pot' ? `, ${gbp(s.freeTotal)} tax-free` : ''}. ${s.runsOut ? `<b>Used up in ${tyLabel(s.runsOut)}.</b>` : `${short(s.bal / (T.rows[T.rows.length - 1].k))} left at the end, in today's money.`}`;
      return `<section class="card ip-src${s.role === 'use' ? '' : ' off'}" data-src="${s.id}">
        <div class="ip-srctop"><b class="ip-rank">${i + 1}</b><span class="ip-what"><b>${esc(s.a.name)}</b><small>${s.kind === 'pot' ? 'Pension pot' : s.a.type === 'isa' ? 'ISA' : s.taxed ? 'Savings, interest taxed' : 'Investments'} · ${short(s.start)} at the start</small></span>
          <span class="ip-move"><button data-act="tgMove" data-id="${s.id}" data-v="-1" ${i ? '' : 'disabled'} aria-label="Use ${esc(s.a.name)} sooner">↑</button><button data-act="tgMove" data-id="${s.id}" data-v="1" ${i < n - 1 ? '' : 'disabled'} aria-label="Use ${esc(s.a.name)} later">↓</button></span></div>
        <div class="seg small ip-role" role="radiogroup" aria-label="${esc(s.a.name)}">${Object.entries(ROLES).map(([k, v]) => `<button role="radio" aria-checked="${s.role === k}" class="${s.role === k ? 'on' : ''}" data-act="tgRole" data-id="${s.id}" data-v="${k}">${v}</button>`).join('')}</div>
        <p class="small ip-res">${res}</p>
        <div class="ip-fields">${s.role !== 'off' ? how + val : ''}${keep}${tfc}${gia}${top}</div>
        ${s.kind === 'pot' && s.tfcWay !== 'none' && s.crysNow ? `<p class="small">Money already in drawdown is used first and taxed in full; a quarter of the rest is tax-free${s.tfcWay === 'lump' ? ' until the lump sum is taken' : ''}.</p>` : ''}
        ${s.kind === 'pot' && s.tfcWay === 'lump' ? `<p class="small">The lump sum is a quarter of the pot, up to your allowance; the rest moves into drawdown, still invested, and is taxed in full when taken. Into an ISA, only up to the ${gbp(ISA_LIMIT)} limit; the rest goes into savings.</p>` : ''}
        ${s.gia ? `<p class="small">Gains are taxed when you sell (18% or 24% over the £3,000 exemption), and dividends each year (over the £500 allowance).${T.cgt ? ` About ${gbp(T.cgt)} of capital gains tax over the plan.` : ''}</p>` : ''}
        <details class="tg-more" data-fold="more:${s.id}" ${isOpen('more:' + s.id) ? 'open' : ''}><summary>${s.kind === 'pot' ? 'Growth' : 'Interest or growth'} ${s.growth}%${s.charge ? ` · charges ${s.charge}%` : ''}${s.charge2 != null && s.chargeFrom ? `, ${s.charge2}% from ${fmtDate(s.chargeFrom)}` : ''}</summary><div class="ip-fields">
          <label class="ip-field"><span>${s.kind === 'pot' ? 'Growth' : 'Interest or growth'} % a year</span><input inputmode="decimal" data-on="change" data-act="tgGrowth" data-id="${s.id}" data-pot="${s.kind === 'pot' ? 1 : ''}" value="${s.growth}"></label>
          <label class="ip-field"><span>Charges % a year</span><input inputmode="decimal" data-on="change" data-act="tgCharge" data-id="${s.id}" data-pot="${s.kind === 'pot' ? 1 : ''}" value="${s.charge ?? ''}"></label>
          <label class="ip-field"><span>Charges change to %</span><input inputmode="decimal" data-on="change" data-act="tgCharge2" data-id="${s.id}" data-pot="${s.kind === 'pot' ? 1 : ''}" value="${s.charge2 ?? ''}" placeholder="—"></label>
          <label class="ip-field"><span>from</span><input type="date" data-on="change" data-act="tgChargeFrom" data-id="${s.id}" data-pot="${s.kind === 'pot' ? 1 : ''}" value="${s.chargeFrom || ''}"></label>
        </div></details></section>`;
    };
    const used = T.srcs.filter((s) => s.used);
    const table = `<details class="card" data-fold="table" ${isOpen('table') ? 'open' : ''}><summary><b>Year by year</b> <small>a year, before tax unless shown</small></summary><div class="table-wrap"><table class="ip-table ip-wide">
      <thead><tr><th>Tax year</th><th>Age</th><th>Final salary</th><th>State</th>${used.map((s) => `<th>${esc(s.a.name)}</th>`).join('')}<th>Tax-free</th><th>Tax</th><th>After tax</th><th>Target</th><th>±</th></tr></thead>
      <tbody>${T.rows.map((r) => `<tr class="${r.over > 100 ? 'tg-40' : ''}"><td>${r.label}${r.frac < 0.99 ? '*' : ''}</td><td>${r.age}</td><td>${gbp(r.db)}</td><td>${gbp(r.state)}</td>${used.map((s) => `<td>${r.per[s.id] ? gbp(r.per[s.id].cash) : '—'}</td>`).join('')}<td>${gbp(Object.values(r.per).reduce((t, x) => t + x.free, 0))}</td><td>${gbp(r.tax)}${r.over > 100 ? ' ⚠' : ''}</td><td>${gbp(r.net)}</td><td>${gbp(r.target)}</td><td class="${r.diff < -1200 ? 'neg' : 'pos'}">${r.diff < -1200 ? '−' : '+'}${gbp(Math.abs(r.diff))}</td></tr>`).join('')}</tbody></table></div>
      <p class="foot">In the pounds of each year.${T.rows[0].frac < 0.99 ? ` * Part of a year, from ${fmtDate(T.start)}.` : ''} ⚠ some income taxed at 40%.</p></details>`;
    return `${head('Order and pots', '', '#/target', 'Your plan')}
      <p class="pad small">Your plan uses these in turn until your target is met. <b>Use</b>: drawn in this order. <b>Suggest if short</b>: only offered when there's a gap. <b>Keep</b>: left alone, such as a reserve.</p>
      ${T.srcs.map(row).join('')}${table}`;
  }

  // ---------------- 4. what can I take?
  function takeView() {
    const T = plan();
    if (!T || T.needDob || !T.rows.length) return views.target();
    const c = T.cfg, tk = { leave: 50000000, keep: null, keepIsas: true, kind: 'level', age: Math.min(T.untilAge - 1, 75), later: 350000, ...(c.take || {}) };
    const pots = T.srcs.filter((s) => s.kind === 'pot');
    const keep = tk.keep || pots.filter((s, i) => i === pots.length - 1 && pots.length > 2).map((s) => s.id);
    const M = maxTake(L(), todayISO(), dobOf(), { leave: tk.leave, keep, keepIsas: tk.keepIsas, kind: tk.kind, age: tk.age, later: tk.later });
    const X = M?.X;
    const end = X?.rows[X.rows.length - 1];
    const step = tk.kind === 'step';
    const fate = (s) => { const x = X.srcs.find((y) => y.id === s.id); return !x ? '' : x.runsOut ? `used up in ${tyLabel(x.runsOut)}` : `${short(x.bal / end.k)} at ${T.untilAge}`; };
    const guaranteed = (() => { const r = X?.rows.find((y) => y.state > 0 && y.frac > 0.99); return r ? perMonth(r, today$(r, (r.after.db || 0) + (r.after.state || 0))) : 0; })();
    return `${head('What can I take?', '', '#/target', 'Your plan')}
      <section class="card ip-take">
        <label class="ip-amount"><span>Leave at ${T.untilAge}</span><span class="tg-amt small-amt">£<input inputmode="decimal" data-on="change" data-act="tkLeave" value="${Math.round(tk.leave / 100)}" aria-label="Leave at the end, in today's money"></span></label>
        <p class="small">Tell it what to keep, and it works out the most you can spend. In today's money: pots, ISAs and savings together.</p>
        <fieldset class="ip-checks"><legend class="small">Keep as a reserve</legend>
          ${pots.map((s) => `<label class="check"><input type="checkbox" data-on="change" data-act="tkKeep" data-id="${s.id}" ${keep.includes(s.id) ? 'checked' : ''}> ${esc(s.a.name)} <small>${short(s.start)}</small></label>`).join('')}
          <label class="check"><input type="checkbox" data-on="change" data-act="tkIsas" ${tk.keepIsas ? 'checked' : ''}> Don't touch my ISAs or their interest</label>
        </fieldset>
        <p class="foot">Savings keep the amounts set under Order and pots.</p>
      </section>
      <h2 class="pad ip-h">How do you want to spend it?</h2>
      <p class="pad small">Most people spend more while they're younger and fitter.</p>
      <div class="seg ip-shape" role="radiogroup" aria-label="Spending pattern"><button role="radio" aria-checked="${!step}" class="${step ? '' : 'on'}" data-act="tkShape" data-v="level">The same every year</button><button role="radio" aria-checked="${step}" class="${step ? 'on' : ''}" data-act="tkShape" data-v="step">More early, less later</button></div>
      ${step ? `<section class="card ip-steppers">
        <div class="ip-stepper"><span>Spend more until age</span><button data-act="tkAge" data-v="-1" aria-label="Younger">−</button><b>${tk.age}</b><button data-act="tkAge" data-v="1" aria-label="Older">+</button></div>
        <div class="ip-stepper"><span>Then, a month</span><button data-act="tkLater" data-v="-1" aria-label="Less">−</button><b>${gbp(tk.later)}</b><button data-act="tkLater" data-v="1" aria-label="More">+</button></div>
        ${guaranteed ? `<p class="foot">Your final salary and State Pensions alone pay about ${gbp(guaranteed)} a month after tax once they've all started.</p>` : ''}</section>` : ''}
      <section class="card ip-result">
        <span>You can take, each month after tax</span>
        <b class="ip-big">${M?.monthly ? gbp(M.monthly) : '—'}</b>
        <span>${!M?.monthly ? `Not possible: what you keep, and leaving ${gbp(tk.leave)}, don't leave enough to pay ${step ? `${gbp(tk.later)} later` : 'an income'}. Keep less, or leave less.` : step ? `until ${tk.age}, then ${gbp(tk.later)}` : `every year to ${T.untilAge}`}</span>
        <small>In today's money, rising ${T.cfg.growth.mode === 'fixed' ? 'not at all' : 'as your plan says'}. Your target now: ${gbp(c.monthly)}.</small>
        ${M?.monthly ? `<button class="ip-use" data-act="tkUse">Use this as my target</button>` : ''}
      </section>
      ${M?.monthly ? `<h2 class="pad ip-h">How it works</h2>
      <section class="card"><ul class="ip-kept">${X.srcs.map((s) => `<li><span>${esc(s.a.name)}${s.role === 'off' ? ', kept' : ''}</span><span>${fate(s)}</span></li>`).join('')}
        <li class="ip-sum"><span><b>Left at ${T.untilAge}</b></span><span><b>${short(X.leftReal)}</b></span></li></ul></section>
      ${X.higher.length ? `<p class="bill-warn pad">The catch: some income is taxed at 40% in ${X.higher.length} year${X.higher.length === 1 ? '' : 's'}, from ${X.higher[0].label}, because the pots pay more than your 20% band allows. Using some ISA interest instead keeps more at 20%.</p>` : '<p class="bill-ok pad">✓ No income taxed at 40%.</p>'}` : ''}
      ${M?.monthly ? (() => { const S = stressTests(L(), todayISO(), dobOf(), { leave: tk.leave, keep, keepIsas: tk.keepIsas, kind: tk.kind, age: tk.age, later: tk.later }).filter((x) => x.stress);
        return `<h2 class="pad ip-h">If things go worse than planned</h2><section class="card"><ul class="ip-kept">${S.map((x) => `<li><span><b>${x.name}</b><small class="ip-blk">${x.note}</small></span><span>${x.take ? gbp(x.take) : 'Not possible'}${step && x.take ? '<small class="ip-blk">until ' + tk.age + '</small>' : ''}</span></li>`).join('')}</ul>
          <p class="foot">The most you could take in each case, leaving the same amount. Planning on the lowest of these gives you a margin.</p></section>${estateCard(X, 'on this plan')}`; })() : ''}
      <p class="foot pad">Pots are used biggest first, as needed, with a quarter of each slice tax-free. Uses your pots' growth and charges and your plan's inflation. A bad run of returns early on would lower these figures. Not advice.</p>`;
  }

  // ---------------- 5. what's left each month
  function leftView() {
    const T = plan();
    if (!T || T.needDob || !T.rows.length) return views.target();
    const money = sessionStorage.getItem('tgLeftMoney') || 'year';
    const show = (r, v) => (money === 'today' ? today$(r, v) : v);
    const c = T.cfg;
    const head5 = head("What's left each month", '', '#/target', 'Your plan');
    if (!T.costs.annual) return `${head5}<section class="card"><p class="small">Set up your costs first: Reports › Budgets › Costs from my last 12 months.</p><a class="btn primary" href="#/costs">Set up my costs</a></section>`;
    const pick = T.rows.filter((r, i) => i === 0 || i === T.rows.length - 1 || (r.y - T.rows[0].y) % 5 === 0);
    const r4 = T.rows.find((r) => r.frac > 0.99) || T.rows[0];
    const lastLeft = T.rows[T.rows.length - 1];
    const neg = T.rows.find((r) => r.left < 0);
    const g = c.growth.mode;
    const msg = g === 'fixed'
      ? `Your income stays at ${gbp(c.monthly)} a month while your costs rise about ${T.costs.rate.toFixed(1)}% a year, so what's left shrinks${neg ? `: from ${neg.label} your costs are more than your income` : ''}. By ${lastLeft.label}, ${gbp(c.monthly)} buys what about ${gbp(Math.round(c.monthly / lastLeft.k))} does today.`
      : `Your income rises ${T.growth.toFixed(1)}% a year and your costs about ${T.costs.rate.toFixed(1)}%, so what's left ${T.growth < T.costs.rate - 0.05 ? 'narrows' : 'keeps pace'}${lastLeft.left >= 0 ? `: ${gbp(show(lastLeft, perMonth(lastLeft, lastLeft.left)))} a month by ${lastLeft.label}` : ''}.${neg ? ` From ${neg.label} your costs are more than your income.` : ''}`;
    const isas = T.srcs.filter((s) => s.a.type === 'isa');
    const saving = c.save?.to;
    const savedAll = T.rows.reduce((t, r) => t + r.saved, 0);
    return `${head5}
      <section class="card ip-left">
        <div class="ip-3"><div><span>Income</span><b>${gbp(show(r4, perMonth(r4, r4.net)))}</b></div><div><span>Costs</span><b>${gbp(show(r4, perMonth(r4, r4.cost)))}</b></div><div><span>Left over</span><b class="${r4.left < 0 ? 'neg' : 'pos'}">${gbp(show(r4, perMonth(r4, r4.left)))}</b></div></div>
        <p class="foot ip-c">Your costs plan against your income: ${r4.label}, a month, ${money === 'today' ? "in today's money" : 'in the pounds of that year'}</p>
      </section>
      <section class="card">
        <h3 class="ip-h3">Your income each year</h3>
        <div class="seg small ip-grow" role="radiogroup" aria-label="How your income grows">
          <button role="radio" aria-checked="${g === 'fixed'}" class="${g === 'fixed' ? 'on' : ''}" data-act="tgGrowth2" data-v="fixed">Stays the same</button>
          <button role="radio" aria-checked="${g === 'inflation'}" class="${g === 'inflation' ? 'on' : ''}" data-act="tgGrowth2" data-v="inflation">With inflation, ${T.inflation}%</button>
          <button role="radio" aria-checked="${g === 'costs'}" class="${g === 'costs' ? 'on' : ''}" data-act="tgGrowth2" data-v="costs">With my costs, ${T.costs.rate.toFixed(1)}%</button>
        </div>
        <p class="foot">This sets your income plan everywhere: your target, what each pot pays, and when you'd fall short.</p>
        <h3 class="ip-h3">Show amounts in</h3>
        <div class="seg small" role="radiogroup" aria-label="Money"><button role="radio" aria-checked="${money === 'year'}" class="${money === 'year' ? 'on' : ''}" data-act="tgLeftMoney" data-v="year">Pounds of each year</button><button role="radio" aria-checked="${money === 'today'}" class="${money === 'today' ? 'on' : ''}" data-act="tgLeftMoney" data-v="today">Today's money</button></div>
      </section>
      <p class="pad small ${g === 'fixed' || neg ? 'bill-warn' : ''}">${msg}</p>
      <section class="card"><div class="table-wrap"><table class="ip-table"><thead><tr><th>Year</th><th>Income</th><th>Costs</th><th>Left</th></tr></thead>
        <tbody>${pick.map((r) => `<tr><td><b>${r.label}</b><small>age ${r.age}</small></td><td>${gbp(show(r, perMonth(r, r.net)))}</td><td>${gbp(show(r, perMonth(r, r.cost)))}</td><td class="${r.left < 0 ? 'neg' : 'pos'}"><b>${r.left < 0 ? '−' : ''}${gbp(Math.abs(show(r, perMonth(r, r.left))))}</b></td></tr>`).join('')}</tbody></table></div>
        <p class="foot">A month. Income is after tax, from your plan; costs are your costs plan, each line rising by its own rate.</p></section>
      <h2 class="pad ip-h">What to do with it</h2>
      <div class="ip-opts">
        ${isas.length ? `<section class="card ip-opt${saving ? ' on' : ''}"><span><b>Save it into an ISA each April</b><small>Up to the ${gbp(ISA_LIMIT)} yearly allowance, less any top-ups from savings.${saving ? ` About ${short(savedAll)} saved over the plan; ${short(T.leftReal)} left at ${T.untilAge}, in today's money.` : ''}</small>
          <select data-on="change" data-act="tgSaveTo" aria-label="Which ISA"><option value="">Choose an ISA</option>${isas.map((s) => `<option value="${s.id}" ${saving === s.id ? 'selected' : ''}>${esc(s.a.name)}</option>`).join('')}</select></span></section>` : ''}
        <section class="card ip-opt"><span><b>Take less from your pots</b><small>Set your target to your costs plus a margin, and leave more invested.</small></span><button data-act="tgToCosts">Costs + £500</button></section>
        <section class="card ip-opt${!saving ? ' on' : ''}"><span><b>Keep it to spend</b><small>Holidays, gifts, the next car.</small></span>${saving ? '<button data-act="tgSaveTo" data-v="">Choose this</button>' : '<span class="ip-tick">✓</span>'}</section>
      </div>
      <p class="foot pad">Costs come from Reports › Budgets › Costs from my last 12 months. Untick any that end, such as car finance, there.</p>`;
  }

  // ---------------- this tax year: plan against what you've taken, and the checks for it
  function yearCard(T) {
    const Y = thisYear(L(), todayISO(), T);
    const startsSoon = T.start <= `${Y.y + 2}-04-05`;
    if (!Y.started && !startsSoon) return '';
    const checks = [];
    if (Y.started) checks.push(`<li>Take what's planned before <b>5 April ${Y.y + 1}</b> (${Y.daysLeft} days): the 20% band left unused this year doesn't carry over.</li>`);
    if (Y.firstEver) checks.push(`<li>Your first withdrawal from a pot is often taxed on an emergency code. Claim the extra back with form P55 (or P53Z/P50Z), or wait for HMRC to adjust your code.</li>`);
    if (Y.contributing) checks.push(`<li>Once you take taxable money from a pot, you can only pay in £10,000 a year to money purchase pensions (the money purchase annual allowance). Taking only tax-free cash doesn't trigger it.</li>`);
    checks.push(`<li>Tell your provider how much to crystallise, and check the tax-free part is 25% of the slice.</li>`);
    const yr = T.rows.find((r) => r.y === (Y.started ? Y.y : taxYearStart(T)));
    for (const l of yr?.lumps || []) { const p = T.srcs.find((s) => s.id === l.id), to = T.srcs.find((s) => s.id === l.to); checks.unshift(`<li>Take <b>${gbp(l.amount)}</b> tax-free cash from ${esc(p?.a.name || 'your pot')}${to ? ` into ${esc(to.a.name)}` : ''}, and move the rest into drawdown, still invested.</li>`); }
    if (yr?.cgt) checks.push(`<li>Selling investments this year: about ${gbp(yr.cgt)} capital gains tax, due on your Self Assessment return by 31 January.</li>`);
    if (T.scot) checks.push(`<li>Scottish rates: check your tax code starts with S.</li>`);
    const rows = Y.items.map((x) => `<li><span>${esc(x.s.a.name)}</span><span>${gbp(x.taken)} of ${gbp(x.planned)}${x.left ? ` · ${gbp(x.left)} still to take` : ' ✓'}</span></li>`).join('');
    return `<section class="card ip-year"><h3 class="ip-h3">${Y.started ? `This tax year, ${Y.label}` : `When your plan starts, ${tyLabel(taxYearStart(T))}`}</h3>
      ${Y.started ? (rows ? `<ul class="ip-kept">${rows}</ul>` : '<p class="small">Nothing planned from your pots this year.</p>') : `<p class="small">Your plan starts on ${fmtDate(T.start)}. Each year, this card will show what's planned from each pot against what you've taken.</p>`}
      <details class="tg-more" data-fold="checks" ${isOpen('checks') ? 'open' : ''}><summary>Things to check</summary><ul class="ip-checklist">${checks.join('')}</ul></details></section>`;
  }
  const taxYearStart = (T) => T.rows[0].y;

  // ---------------- stress tests on the plan
  function stressCard(T) {
    const S = STRESS.filter((x) => x.stress).map((x) => ({ ...x, X: targetPlan(L(), todayISO(), dobOf(), { stress: x.stress }) }));
    const line = (x) => x.X.short.length ? `<span class="neg">Short from ${x.X.firstShort.label}</span>` : '<span class="pos">✓ Still met</span>';
    return `<section class="card"><h3 class="ip-h3">If things go worse than planned</h3>
      <ul class="ip-kept">${S.map((x) => `<li><span><b>${x.name}</b><small class="ip-blk">${x.note}</small></span>${line(x)}</li>`).join('')}</ul>
      <p class="foot"><a href="#/target/take">What can I take?</a> shows the safe amount in each case.</p></section>`;
  }

  // ---------------- later-life care
  function careCard(T) {
    const c = T.cfg.care || {};
    return `<section class="card"><label class="check"><input type="checkbox" data-on="change" data-act="tgCare" ${c.on ? 'checked' : ''}> <b>Allow for care costs later in life</b></label>
      ${c.on ? `<div class="ip-fields"><label class="ip-field"><span>From age</span><input inputmode="numeric" data-on="change" data-act="tgCareAge" value="${c.age || 85}"></label><label class="ip-field"><span>£ a year, today's money</span><input inputmode="decimal" data-on="change" data-act="tgCareAmt" value="${Math.round((c.annual || 6000000) / 100)}"></label></div>
        <p class="foot">Added to what your plan must pay from that age, rising like your target. Residential care in England often costs £50,000 to £70,000 a year.</p>` : '<p class="foot">Adds a yearly cost from an age you choose, such as 85, so you can see whether your plan could pay for it.</p>'}</section>`;
  }

  // ---------------- inheritance: what your family gets
  function estateCard(T, label) {
    const E = estateAtEnd(L(), todayISO(), T); if (!E) return '';
    const I = isasFirst(L(), todayISO(), dobOf(), T), EI = estateAtEnd(L(), todayISO(), I);
    return `<section class="card"><h3 class="ip-h3">What your family gets${label ? `, ${label}` : ''}</h3>
      <ul class="ip-kept"><li><span>Pension pots</span><span>${short(E.pots)}</span></li><li><span>ISAs, savings and investments</span><span>${short(E.rest)}</span></li><li><span>Home and everything else</span><span>${short(E.other)}</span></li>
        <li><span>Inheritance tax</span><span class="${E.tax ? 'neg' : ''}">${E.tax ? '−' + short(E.tax) : '£0'}</span></li>
        ${E.heirTax ? `<li><span>Their income tax on the pots, at <select class="ip-inline" data-on="change" data-act="tgHeirRate" aria-label="Their income tax rate">${[0, 20, 40, 45].map((r) => `<option value="${r}" ${E.heirRate === r ? 'selected' : ''}>${r}%</option>`).join('')}</select></span><span class="neg">−${short(E.heirTax)}</span></li>` : ''}<li class="ip-sum"><span><b>To your family, at ${E.age}</b></span><span><b>${short(E.net)}</b></span></li></ul>
      <p class="foot">In today's money. Pension pots count for inheritance tax from 6 April 2027. If you die at 75 or over, whoever inherits a pot also pays income tax on what they take out, at their own rate: choose it above (40% to start). Tax-free bands (${short(E.bands)} here) are frozen to April 2031 and assumed to rise with prices after; uses any unused bands set under Estate.</p>
      ${EI ? `<p class="small ip-cmp">If you spent your ISAs and savings <b>before</b> your pots: ${short(EI.net)} to your family, ${EI.tax ? `${short(EI.tax)} inheritance tax` : 'no inheritance tax'}${I.short.length !== T.short.length ? `, and your target is ${I.short.length < T.short.length ? 'met more often' : 'missed more often'}` : ''}.</p>` : ''}</section>`;
  }

  // ---------------- first time: three questions, then the plan
  function guideView(T) {
    const c = T.cfg, pots = T.srcs.filter((s) => s.kind === 'pot'), isas = T.srcs.filter((s) => s.a.type === 'isa');
    const db = T.finals.find((x) => x.amount && x.from);
    const first = pots.find((s) => s.role === 'use') || pots[0];
    return `${api.retireTabs('plan')}
      <p class="pad small ip-intro">Three questions, and the app works out the rest: which pot to take from each year, the tax-free part, the tax, and whether it lasts. Everything can be changed later.</p>
      <form class="card gd-form" data-guide>
        <h3 class="ip-h3">1. How much do you want each month, after tax?</h3>
        <label class="ip-field big-field"><span>£ a month, in today's money</span><input name="monthly" inputmode="decimal" value="${Math.round(c.monthly / 100)}"></label>
        <label class="check-row small"><input type="checkbox" name="rise" ${c.growth.mode === 'inflation' ? 'checked' : ''}> Rising with inflation each year</label>
        <h3 class="ip-h3">2. From when?</h3>
        ${db ? `<label class="check-row"><input type="radio" name="when" value="db" ${!c.start ? 'checked' : ''}> When ${esc(db.a.name)} starts, ${fmtDate(db.from)}</label>` : ''}
        <label class="check-row"><input type="radio" name="when" value="date" ${c.start || !db ? 'checked' : ''}> From a date: <input type="date" name="start" value="${c.start || T.start}"></label>
        ${pots.length ? `<h3 class="ip-h3">3. Which pot first?</h3>
          ${pots.map((s) => `<label class="check-row"><input type="radio" name="first" value="${s.id}" ${s.id === first?.id ? 'checked' : ''}> ${esc(s.a.name)}, ${short(s.now)}</label>`).join('')}
          <p class="small">The others are kept in reserve, and suggested if there's a gap. Each slice is a quarter tax-free, up to the 40% line.</p>` : ''}
        ${isas.length ? `<label class="check-row small"><input type="checkbox" name="isa" ${isas.some((s) => s.role === 'use') ? 'checked' : ''}> Use my ISAs' interest too, leaving the money in</label>` : ''}
        <div class="buttons"><button type="button" class="primary" data-act="gdSave">Show my plan</button></div>
      </form>
      <p class="pad"><button class="link" data-act="gdSkip">Skip: show me everything</button></p>`;
  }
  actions.gdSave = () => {
    const F = document.querySelector('[data-guide]'); if (!F) return;
    const T = plan(), c = cfg(), sources = { ...(c.sources || {}) };
    const monthly = Math.round((parseMoney(F.monthly.value) || 0)); if (!monthly) { alert('Enter how much you want each month.'); return; }
    const first = F.first ? [...F.querySelectorAll('[name=first]')].find((x) => x.checked)?.value : null;
    for (const s of T.srcs) {
      if (s.kind === 'pot') sources[s.id] = { ...(sources[s.id] || {}), role: s.id === first ? 'use' : 'suggest', how: 'line' };
      if (s.a.type === 'isa' && F.isa) sources[s.id] = { ...(sources[s.id] || {}), role: F.isa.checked ? 'use' : 'suggest', how: 'interest' };
    }
    const when = [...F.querySelectorAll('[name=when]')].find((x) => x.checked)?.value;
    const order = first ? [first, ...T.srcs.map((s) => s.id).filter((id) => id !== first)] : c.order;
    api.store.apply({ type: 'setSettings', settings: { penTarget: { ...c, monthly, start: when === 'date' ? F.start.value || null : null, growth: { ...c.growth, mode: F.rise.checked ? 'inflation' : 'fixed' }, sources, order, guided: true } } });
    location.hash = '#/target';
  };
  actions.gdSkip = () => { save({ guided: true }); location.hash = '#/target'; };

  // ---------------- the 6 April review
  function reviewView() {
    const T = plan();
    if (!T || T.needDob || !T.rows.length) return views.target();
    const R = reviewYear(L(), todayISO(), T), O = api.oddsNow ? api.oddsNow() : null;
    const row = T.rows.find((r) => r.y === R.y) || T.rows[0];
    const g = L().settings?.odds?.guard;
    const pc = (v) => `${v >= 0 ? '+' : '−'}${Math.abs(v * 100).toFixed(1)}%`;
    const back = R.back ? `<h2 class="pad ip-h">Last tax year, ${R.back.label}</h2>
      <section class="card"><div class="table-wrap"><table class="ip-table rv-table"><thead><tr><th></th><th>Planned</th><th>Taken</th><th>Expected now</th><th>Now</th></tr></thead><tbody>
        ${R.back.lines.map((x) => `<tr><th>${esc(x.name)}</th><td>${short(x.planned)}</td><td class="${Math.abs(x.taken - x.planned) > Math.max(50000, x.planned * 0.1) ? 'rv-off' : ''}">${short(x.taken)}</td><td>${short(x.expected)}</td><td class="${x.now < x.expected ? 'neg' : 'pos'}">${short(x.now)}</td></tr>`).join('')}
      </tbody></table></div>
      <p class="small">${R.back.growth != null ? `Your investments ${R.back.growth >= 0 ? 'grew' : 'fell'} ${pc(R.back.growth)} over the year, after what you took. ` : ''}They're ${short(Math.abs(R.back.invNow - R.back.invExp))} ${R.back.invNow >= R.back.invExp ? 'above' : 'below'} where last April's plan expected.${R.back.last.odds != null ? ` Last April the plan lasted in ${R.back.last.odds}% of futures${O ? `; now ${O.pct}%` : ''}.` : ''}</p>
      ${g?.on && R.back.fell ? `<p class="od-note warn">Guardrails: your investments fell, so this year take ${g.cut}% less: <b>${gbp(Math.max(Math.round(T.cfg.monthly * (1 - g.cut / 100)), g.floor ?? Math.round(T.cfg.monthly * 0.9)))} a month</b> instead of ${gbp(T.cfg.monthly)}. Your target goes back up next year.</p>` : ''}</section>`
      : `<section class="card"><p class="small">${R.reviews.some((r) => r.ty < R.y) ? `No review was saved for ${tyLabel(R.y - 1)}.` : 'This is your first review.'} Save it below; next April this screen will compare what happened with what was planned.</p></section>`;
    const items = T.srcs.filter((s) => row.per[s.id]?.cash).map((s) => `<li><span>${esc(s.a.name)}</span><span>${gbp(row.per[s.id].cash)}${row.per[s.id].free ? ` (${gbp(row.per[s.id].free)} tax-free)` : ''}</span></li>`).join('');
    return `${head('Your 6 April review', '', '#/target', 'Your plan')}
      <p class="pad small ip-intro">Each April: see how last year went against the plan, then save this year's plan to check next April. Your plan always starts from your accounts' latest values.</p>
      ${back}
      <h2 class="pad ip-h">${row.y === R.y ? `This tax year, ${R.label}` : `When your plan starts, ${row.label}`}</h2>
      <section class="card"><ul class="ip-kept">
        <li><span>Your target</span><span>${gbp(T.cfg.monthly)} a month</span></li>
        ${row.state || row.db ? `<li><span>Guaranteed pensions</span><span>${gbp(row.state + row.db)}</span></li>` : ''}
        ${items}
        <li><span>Tax, about</span><span>${gbp(row.tax)}</span></li>
        <li class="ip-sum"><span><b>After tax</b></span><span><b>${gbp(row.net)}</b></span></li></ul>
        ${(row.lumps || []).map((l) => { const to = T.srcs.find((s) => s.id === l.to); return `<p class="small">Also: a <b>${gbp(l.amount)}</b> tax-free lump sum from ${esc(T.srcs.find((s) => s.id === l.id)?.a.name || 'your pot')}${to ? `, into ${esc(to.a.name)}${to.a.type === 'isa' && l.amount > ISA_LIMIT ? ` (up to the ${gbp(ISA_LIMIT)} ISA limit; the rest into savings)` : ''}` : ', to spend'}.</p>`; }).join('')}
        <p class="small">${row.diff < -1200 ? `<b>${gbp(-row.diff)} short of your target this year.</b> See ways to fill the gap on your plan.` : 'Your target is met this year.'}${O ? ` The plan lasts in ${O.pct}% of futures.` : ''}</p>
        ${R.done ? `<p class="bill-ok">✓ Saved on ${fmtDate(R.done.date)}.</p><button class="link" data-act="tgReview">Save again</button>` : `<button class="btn primary" data-act="tgReview">Save this year's review</button>`}</section>
      ${R.reviews.length ? `<h2 class="pad ip-h">Past reviews</h2><section class="card"><ul class="ip-kept">${[...R.reviews].reverse().map((r) => `<li><span>${tyLabel(r.ty)}, saved ${fmtDate(r.date)}</span><span>${gbp(r.monthly)} a month${r.odds != null ? ` · ${r.odds}%` : ''}</span></li>`).join('')}</ul></section>` : ''}`;
  }
  actions.tgReview = () => {
    const T = plan(); if (!T || !T.rows.length) return;
    const O = api.oddsNow ? api.oddsNow() : null;
    const snap = snapshotFor(L(), todayISO(), T, { odds: O ? O.pct : null });
    const list = (L().settings?.planReviews || []).filter((r) => r.ty !== snap.ty);
    api.store.apply({ type: 'setSettings', settings: { planReviews: [...list, snap].slice(-30) } });
    api.toast('Review saved');
  };

  // ---------------- saved plans, side by side
  function compareView() {
    const T = plan();
    if (!T || T.needDob || !T.rows.length) return views.target();
    const saved = L().settings?.penScenarios || [];
    const sum = (X) => ({ monthly: X.cfg.monthly, short: X.short.length, first: X.firstShort?.label, tax: X.tax, left: X.leftReal, higher: X.higher.length, est: estateAtEnd(L(), todayISO(), X) });
    const cur = sum(T);
    const crash = (over) => targetPlan(L(), todayISO(), dobOf(), { ...over, stress: { crash: 0.3 } });
    const items = [{ name: 'Your plan now', cfg: null, m: cur, c: crash({}) }, ...saved.map((x, i) => { const X = targetPlan(L(), todayISO(), dobOf(), x.cfg); return { name: x.name, i, cfg: x.cfg, m: sum(X), c: crash(x.cfg) }; })];
    const cell = (x) => `<section class="card ip-scen"><div class="ip-ph"><b>${esc(x.name)}</b>${x.cfg ? `<span><button class="link" data-act="scLoad" data-i="${x.i}">Use</button> · <button class="link" data-act="scDel" data-i="${x.i}">Delete</button></span>` : ''}</div>
      <ul class="ip-kept"><li><span>Target</span><span>${gbp(x.m.monthly)} a month</span></li>
      <li><span>Target met</span><span class="${x.m.short ? 'neg' : 'pos'}">${x.m.short ? `short from ${x.m.first}` : '✓ every year'}</span></li>
      <li><span>Income tax, in all</span><span>${short(x.m.tax)}</span></li>
      <li><span>Years with 40% tax</span><span>${x.m.higher}</span></li>
      <li><span>Left at ${T.untilAge}, today's money</span><span>${short(x.m.left)}</span></li>
      <li><span>To your family after IHT</span><span>${x.m.est ? short(x.m.est.net) : '—'}</span></li>
      <li><span>With an early 30% fall</span><span class="${x.c.short.length ? 'neg' : 'pos'}">${x.c.short.length ? `short from ${x.c.firstShort.label}` : '✓ still met'}</span></li></ul></section>`;
    return `${head('Saved plans', '', '#/target', 'Your plan')}
      <section class="card"><label class="ip-field"><span>Save your plan as it is now</span><input id="scName" placeholder="e.g. Spend more until 70" maxlength="40"></label><button class="primary wide" data-act="scSave">Save this plan</button>
      <p class="foot">Saves your target, order, how each pot is taken and your spending pattern. Growth and charges stay with each pension.</p></section>
      <div class="ip-scens">${items.map(cell).join('')}</div>`;
  }

  // ---------------- a plan report to print or save as PDF
  function reportView() {
    const T = plan();
    if (!T || T.needDob || !T.rows.length) return views.target();
    const P = periods(T), S = stressTests(L(), todayISO(), dobOf()), E = estateAtEnd(L(), todayISO(), T);
    const c = T.cfg;
    return `<header class="no-print"><a href="#/target" class="back">‹ Your plan</a><span><button class="link" data-act="tgCSV">Spreadsheet for an adviser</button> <button class="link" data-act="tgPrint">Print or save as PDF</button></span></header>
      <article class="ip-report">
      <h1>Retirement income plan</h1>
      <p class="small">Prepared ${fmtDate(todayISO())} with Mark's Finance System. A model, not advice: figures depend on the assumptions below.</p>
      <h2>Summary</h2>
      <p>Target: <b>${gbp(c.monthly)} a month after tax</b> in today's money, ${growthWords(T)}${c.shape.kind === 'step' ? `, then ${gbp(c.shape.later)} from age ${c.shape.age}` : ''}${c.care?.on ? `, plus care of ${gbp(c.care.annual)} a year from ${c.care.age}` : ''}. Starts ${fmtDate(T.start)}, to age ${T.untilAge}.</p>
      <p>${T.firstShort ? `The target is met until ${tyLabel(T.firstShort.y - 1)} and is short in ${T.short.length} year${T.short.length === 1 ? '' : 's'} from ${T.firstShort.label}.` : 'The target is met every year.'} ${T.higher.length ? `Some income is taxed at 40% in ${T.higher.length} year${T.higher.length === 1 ? '' : 's'}.` : 'No income is taxed at 40%.'} Income tax over the plan: ${short(T.tax)}. Left at ${T.untilAge}: ${short(T.leftReal)} in today's money${E ? `; ${short(E.net)} to family after ${E.tax ? short(E.tax) : 'no'} inheritance tax` : ''}.</p>
      <h2>Assumptions</h2>
      <ul>${T.srcs.map((s) => `<li>${esc(s.a.name)}: ${short(s.now)} now; ${ROLES[s.role].toLowerCase()}${s.role === 'use' ? `, ${(s.kind === 'pot' ? POT_MODES : ACCT_MODES)[s.how].toLowerCase()}` : ''}; growth ${s.growth}%${s.charge ? `, charges ${s.charge}%${s.charge2 != null && s.chargeFrom ? ` (${s.charge2}% from ${fmtDate(s.chargeFrom)})` : ''}` : ''}${s.kind === 'pot' ? (s.tfcWay === 'each' ? '; a quarter of each slice tax-free' : s.tfcWay === 'lump' ? `; tax-free cash as a lump sum in ${tyLabel(s.lumpYear ?? T.rows[0].y)}` : '; tax-free cash already taken') : ''}${s.crysNow ? `, ${short(s.crysNow)} already in drawdown` : ''}.</li>`).join('')}
        ${T.finals.filter((x) => x.amount).map((x) => `<li>${esc(x.a.name)}: ${gbp(x.amount)} a year from ${fmtDate(x.from)}.</li>`).join('')}
        ${T.states.filter((x) => x.amount).map((x) => `<li>${esc(x.a.name)}: ${gbp(x.amount)} a year (today's money) from ${fmtDate(x.from)}.</li>`).join('')}
        <li>Inflation ${T.inflation}% a year. Tax: each year's announced rates; thresholds frozen to April 2031 then rising with prices; savings interest taxed at 24% basic rate from April 2027. Lump sum allowance left: ${gbp(T.tfcAllowance)}.</li></ul>
      <h2>How the income is made up</h2>
      <div class="table-wrap"><table class="ip-table"><thead><tr><th>Years</th><th>Ages</th>${['Final salary', 'State Pension'].map((h) => `<th>${h}</th>`).join('')}<th>From pots and savings</th><th>Total</th><th>Target</th></tr></thead><tbody>
        ${P.map((p) => { const r = p.show, f = (v) => gbp(today$(r, perMonth(r, v))); const fromSrc = Object.keys(r.after).filter((k) => k !== 'db' && k !== 'state').reduce((t, k) => t + r.after[k], 0); return `<tr><td>${p.first.label}${p.rows.length > 1 ? `–${p.last.label}` : ''}</td><td>${p.first.age}–${p.last.age}</td><td>${f(r.after.db || 0)}</td><td>${f(r.after.state || 0)}</td><td>${f(fromSrc)}</td><td>${f(r.net)}</td><td>${f(r.target)}</td></tr>`; }).join('')}
      </tbody></table></div><p class="small">A month after tax, in today's money, for a typical year in each period.</p>
      <h2>Stress tests</h2>
      <table class="ip-table"><thead><tr><th>Case</th><th>Target</th><th>Left at ${T.untilAge}</th></tr></thead><tbody>
        ${S.map((x) => `<tr><td>${x.name}<small>${x.note}</small></td><td>${x.short ? `short from ${x.firstShort.label}` : 'met'}</td><td>${short(x.leftReal)}</td></tr>`).join('')}</tbody></table>
      <h2>Year by year</h2>
      <div class="table-wrap"><table class="ip-table ip-wide"><thead><tr><th>Tax year</th><th>Age</th><th>Guaranteed</th><th>From pots</th><th>Tax-free</th><th>Tax</th><th>After tax</th><th>Target</th></tr></thead><tbody>
        ${T.rows.map((r) => `<tr><td>${r.label}</td><td>${r.age}</td><td>${short(r.db + r.state)}</td><td>${short(Object.values(r.per).reduce((t, x) => t + x.cash, 0))}</td><td>${short(Object.values(r.per).reduce((t, x) => t + x.free, 0))}</td><td>${short(r.tax)}${r.over > 100 ? '*' : ''}</td><td>${short(r.net)}</td><td>${short(r.target)}</td></tr>`).join('')}
      </tbody></table></div><p class="small">A year, in the pounds of each year. * Some income taxed at 40%.</p>
      </article>`;
  }

  // ---------------- actions
  actions.tgMonthly = (el) => { const v = parseMoney(el.value); if (v > 0) save({ monthly: v }); else api.render(); };
  actions.tgStartDate = (el) => save({ start: el.value || null });
  const orderNow = () => { const T = plan(); return T ? T.srcs.map((s) => s.id) : []; };
  actions.tgRole = (el) => { saveSrc(el.dataset.id, { role: el.dataset.v }); };
  actions.tgHow = (el) => saveSrc(el.dataset.id, { how: el.value });
  actions.tgPct = (el) => { const v = parseFloat(String(el.value).replace('%', '')); saveSrc(el.dataset.id, { pct: isFinite(v) && v >= 0 && v <= 100 ? v : 0 }); };
  actions.tgAmount = (el) => saveSrc(el.dataset.id, { amount: Math.max(0, parseMoney(el.value) || 0) });
  actions.tgKeep = (el) => saveSrc(el.dataset.id, { keep: Math.max(0, parseMoney(el.value) || 0) });
  actions.tgTfc = (el) => setPen(el.dataset.id, { tfcWay: el.value, tfc: el.value !== 'none' });
  actions.tgHeirRate = (el) => api.store.apply({ type: 'setSettings', settings: { estate: { ...(L().settings?.estate || {}), heirRate: +el.value } } });
  actions.tgLumpYear = (el) => setPen(el.dataset.id, { lumpYear: +el.value });
  actions.tgLumpTo = (el) => setPen(el.dataset.id, { lumpTo: el.value || null });
  actions.tgCrys = (el) => setPen(el.dataset.id, { crys: Math.max(0, parseMoney(el.value) || 0) });
  actions.tgCost = (el) => saveSrc(el.dataset.id, { cost: el.value.trim() === '' ? null : Math.max(0, parseMoney(el.value) || 0) });
  actions.tgYield = (el) => saveSrc(el.dataset.id, { yield: Math.max(0, Math.min(20, parseFloat(el.value) || 0)) });
  actions.tgTopFrom = (el) => { const c = cfg().sources?.[el.dataset.id]?.topUp || {}; saveSrc(el.dataset.id, { topUp: { ...c, from: el.value || null, amount: c.amount || (el.value ? ISA_LIMIT : 0) } }); };
  actions.tgTopAmt = (el) => { const c = cfg().sources?.[el.dataset.id]?.topUp || {}; saveSrc(el.dataset.id, { topUp: { ...c, amount: Math.max(0, parseMoney(el.value) || 0) } }); };
  actions.tgMove = (el) => {
    const ids = orderNow(), i = ids.indexOf(el.dataset.id), j = i + +el.dataset.v;
    if (i < 0 || j < 0 || j >= ids.length) return;
    [ids[i], ids[j]] = [ids[j], ids[i]];
    save({ order: ids });
  };
  actions.tgSugg = (el) => {
    let list = []; try { list = JSON.parse(sessionStorage.getItem('tgSugg') || '[]'); } catch { /* */ }
    const over = list[+el.dataset.i]; if (!over) return;
    save(over);
    api.toast('Plan updated');
  };
  actions.tgCare = (el) => save({ care: { age: 85, annual: 6000000, ...(cfg().care || {}), on: el.checked } });
  actions.tgCareAge = (el) => { const v = parseInt(el.value, 10); save({ care: { ...(cfg().care || {}), age: v > 50 && v < 110 ? v : 85 } }); };
  actions.tgCareAmt = (el) => save({ care: { ...(cfg().care || {}), annual: Math.max(0, parseMoney(el.value) || 0) } });
  const PLAN_KEYS = ['monthly', 'start', 'growth', 'shape', 'sources', 'order', 'save', 'care'];
  actions.scSave = () => {
    const name = (document.getElementById('scName')?.value || '').trim() || `Plan ${(L().settings?.penScenarios || []).length + 1}`;
    const c = cfg(), snap = {}; for (const k of PLAN_KEYS) if (c[k] !== undefined) snap[k] = c[k];
    api.store.apply({ type: 'setSettings', settings: { penScenarios: [...(L().settings?.penScenarios || []), { name, cfg: JSON.parse(JSON.stringify(snap)) }] }, noUndo: true });
    api.toast(`Saved “${name}”`);
  };
  actions.scLoad = (el) => { const x = (L().settings?.penScenarios || [])[+el.dataset.i]; if (!x) return; save(x.cfg); api.toast(`Your plan is now “${x.name}”`); location.hash = '#/target'; };
  actions.scDel = (el) => { const list = [...(L().settings?.penScenarios || [])]; const [x] = list.splice(+el.dataset.i, 1); if (x && confirm(`Delete “${x.name}”?`)) api.store.apply({ type: 'setSettings', settings: { penScenarios: list }, noUndo: true }); };
  actions.tgPrint = () => window.print();
  actions.tgCSV = () => {
    const T = plan(); if (!T || !T.rows.length) return;
    const blob = new Blob(['\ufeff' + planCSV(L(), todayISO(), T)], { type: 'text/csv;charset=utf-8' });
    const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = `Income plan ${todayISO()}.csv`; a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 4000);
  };

  // ---------------- check the tax against HMRC's own calculator
  function checkView() {
    const T = plan();
    if (!T || T.needDob || !T.rows.length) return views.target();
    const y = taxYearOf(todayISO()), row = T.rows.find((r) => r.y === y);
    const saved = JSON.parse(sessionStorage.getItem('tgCheck') || 'null');
    const other = saved?.other ?? (row ? Math.round(row.other / Math.max(row.frac, 0.01)) : (T.rows[0].other ? Math.round(T.rows[0].other / Math.max(T.rows[0].frac, 0.01) / T.rows[0].k) : 3000000));
    const savings = saved?.savings ?? 0;
    const X = taxSteps(y, { other, savings, scot: T.scot });
    const hmrc = saved?.hmrc ?? null;
    const diff = hmrc != null ? hmrc - X.total : null;
    return `${head('Check the tax', '', '#/target', 'Your plan')}
      <p class="pad small ip-intro">Check the app's tax sums against HMRC's own calculator, for this tax year (${X.label}). Enter a year's income, see the app's working, then type the same figures into HMRC's calculator and compare.</p>
      <section class="card"><div class="ip-fields">
        <label class="ip-field"><span>Pensions and earnings £ a year (before tax)</span><input inputmode="decimal" data-on="change" data-act="tcOther" value="${Math.round(other / 100)}"></label>
        <label class="ip-field"><span>Savings interest £ a year</span><input inputmode="decimal" data-on="change" data-act="tcSavings" value="${Math.round(savings / 100)}"></label></div>
        <p class="small">${row ? "Filled in from your plan's income this year, for a full year: final salary, State Pension and the taxed part of what you take from pots." : 'Your plan hasn\'t started, so this is an example; change it to any income.'}</p></section>
      <h2 class="pad ip-h">The app's working</h2>
      <section class="card"><ul class="ip-kept">${X.steps.map((st) => `<li><span>${st.what}${st.rate ? ` at ${+(st.rate * 100).toFixed(2)}%` : ''}: ${gbp(st.amount)}</span><span>${st.rate ? gbp(st.tax) : '£0'}</span></li>`).join('')}
        ${X.savings ? `<li><span>Tax on savings interest</span><span>${gbp(X.savings)}</span></li>` : ''}
        <li class="ip-sum"><span><b>Income tax for the year</b></span><span><b>${gbp(X.total)}</b></span></li></ul>
        ${T.scot ? '<p class="small">Scottish rates on pensions and earnings; savings at UK rates.</p>' : ''}${X.est.personalAllowance < 1257000 ? '<p class="small">Your personal allowance is reduced: income over £100,000 loses £1 of it for every £2.</p>' : ''}</section>
      <h2 class="pad ip-h">Check it with HMRC</h2>
      <section class="card"><ol class="ip-checklist"><li>Open <a href="https://www.gov.uk/estimate-income-tax" target="_blank" rel="noopener">Estimate your Income Tax</a> on GOV.UK (it opens in your browser; nothing is sent from here).</li>
        <li>Enter ${gbp(other)} as pension income for the year${savings ? `, and ${gbp(savings)} of savings interest` : ''}${T.scot ? ', and say you live in Scotland' : ''}.</li>
        <li>Type HMRC's Income Tax figure here:</li></ol>
        <label class="ip-field"><span>HMRC's figure £</span><input inputmode="decimal" data-on="change" data-act="tcHmrc" value="${hmrc != null ? (hmrc / 100).toFixed(2) : ''}" placeholder="0.00"></label>
        ${diff == null ? '' : Math.abs(diff) <= 500 ? `<p class="bill-ok">✓ The same, to within £5.</p>` : `<p class="bill-warn">${gbp(Math.abs(diff))} ${diff > 0 ? 'more' : 'less'} on HMRC's figure. Check you entered the same income, and that HMRC's includes no National Insurance (there's none on pension income) or other income. If it still differs, tell me what you entered.</p>`}
        <p class="small">HMRC's calculator covers the current tax year only. For capital gains, HMRC also has a <a href="https://www.gov.uk/tax-sell-shares/work-out-your-gain" target="_blank" rel="noopener">shares calculator</a>.</p></section>`;
  }
  const tcSave = (patch) => { const c = JSON.parse(sessionStorage.getItem('tgCheck') || '{}'); sessionStorage.setItem('tgCheck', JSON.stringify({ ...c, ...patch })); api.render(); };
  actions.tcOther = (el) => tcSave({ other: Math.max(0, parseMoney(el.value) || 0), hmrc: null });
  actions.tcSavings = (el) => tcSave({ savings: Math.max(0, parseMoney(el.value) || 0), hmrc: null });
  actions.tcHmrc = (el) => tcSave({ hmrc: el.value.trim() === '' ? null : parseMoney(el.value) });
  actions.tgGrowth2 = (el) => save({ growth: { ...cfg().growth, mode: el.dataset.v } });
  actions.tgLeftMoney = (el) => { sessionStorage.setItem('tgLeftMoney', el.dataset.v); api.render(); };
  actions.tgSaveTo = (el) => save({ save: { to: (el.value ?? el.dataset.v) || null } });
  actions.tgToCosts = () => {
    const T = plan(); if (!T) return;
    const r = T.rows.find((x) => x.frac > 0.99) || T.rows[0];
    const v = Math.ceil((r.cost / 12 / r.k + 50000) / 5000) * 5000;
    save({ monthly: v }); api.toast(`Target set to ${gbp(v)} a month`);
  };
  const pc = (v) => (String(v).trim() === '' ? '' : String(parseFloat(v) || 0));
  const field = (key, val) => (el) => (el.dataset.pot ? setPen(el.dataset.id, { [key]: val(el.value) }) : saveSrc(el.dataset.id, { [key]: val(el.value) }));
  actions.tgGrowth = field('growth', pc);
  actions.tgCharge = field('charge', pc);
  actions.tgCharge2 = field('charge2', pc);
  actions.tgChargeFrom = field('chargeFrom', (v) => v || '');
  // what can I take
  const tk = () => ({ leave: 50000000, keep: null, keepIsas: true, kind: 'level', age: 75, later: 350000, ...(cfg().take || {}) });
  const saveTk = (patch) => save({ take: { ...tk(), ...patch } });
  actions.tkLeave = (el) => { const v = parseMoney(el.value); saveTk({ leave: v >= 0 ? v : 0 }); };
  actions.tkKeep = (el) => {
    const T = plan(); const pots = T.srcs.filter((s) => s.kind === 'pot');
    const cur = tk().keep || pots.filter((s, i) => i === pots.length - 1 && pots.length > 2).map((s) => s.id);
    saveTk({ keep: el.checked ? [...new Set([...cur, el.dataset.id])] : cur.filter((x) => x !== el.dataset.id) });
  };
  actions.tkIsas = (el) => saveTk({ keepIsas: el.checked });
  actions.tkShape = (el) => saveTk({ kind: el.dataset.v });
  actions.tkAge = (el) => { const T = plan(); const a = Math.max(T.rows[0].age + 1, Math.min(T.untilAge - 1, tk().age + +el.dataset.v)); saveTk({ age: a }); };
  actions.tkLater = (el) => saveTk({ later: Math.max(50000, tk().later + 25000 * +el.dataset.v) });
  actions.tkUse = () => {
    const T = plan(), t = tk();
    const pots = T.srcs.filter((s) => s.kind === 'pot');
    const keep = t.keep || pots.filter((s, i) => i === pots.length - 1 && pots.length > 2).map((s) => s.id);
    const M = maxTake(L(), todayISO(), dobOf(), { leave: t.leave, keep, keepIsas: t.keepIsas, kind: t.kind, age: t.age, later: t.later });
    if (!M?.monthly) return;
    save({ monthly: M.monthly, shape: { kind: t.kind, age: t.age, later: t.later }, sources: { ...cfg().sources, ...M.sources }, order: M.order });
    api.toast(`Your target is now ${gbp(M.monthly)} a month`);
    location.hash = '#/target';
  };
}
