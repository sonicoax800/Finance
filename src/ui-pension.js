// Pensions: its own section (bottom tab). Pension pots and final salary schemes are set up
// separately from bank accounts, with valuations, estimates, growth charts and dates.
import { uid, fmt, fmtDate, todayISO, parseMoney, accountById, currencyOf } from './ledger.js';
import { multiLine, monthLabel } from './charts.js';
import {
  PENSION_KINDS, PENSION_STATUS, pensionSummary, potGrowth, dbGrowth, growthSeries, potsSeries, lastMove, statements, kindOf,
  ageOn, earliestAccess, basisLabel, dbStartDate,
} from './pension.js';
import { valueOf } from './invest.js';
import { installRetire } from './ui-retire.js';
import { installTarget } from './ui-target.js';
import { installOdds } from './ui-odds.js';
import { installPenImport } from './ui-penimport.js';
import { INCREASE_MODES } from './retire.js';

// Categorical series colours (validated for both themes; the legend list gives names and values)
const POT_COLORS = ['var(--pot-1)', 'var(--pot-2)', 'var(--pot-3)', 'var(--pot-4)', 'var(--pot-5)', 'var(--pot-6)'];
const RANGES = [['1y', '1Y', 1], ['3y', '3Y', 3], ['5y', '5Y', 5], ['all', 'All', 0]];

export function installPension(api) {
  const { esc, $, $$, actions, views } = api;
  const L = () => api.L;
  const R = installRetire(api);
  actions.penScot = (el) => api.store.apply({ type: 'setSettings', settings: { scottish: !!el.checked } });
  installTarget(api);
  installOdds(api);
  installPenImport(api);
  const dob = () => L().settings?.dob || L().settings?.retire?.birthYear || null;
  const pct = (r, dp = 1) => (r == null || !isFinite(r) ? '—' : `${r < 0 ? '−' : r > 0 ? '+' : ''}${Math.abs(r * 100).toFixed(dp)}%`);
  const rate = (r) => (r == null || !isFinite(r) ? '—' : `${r < 0 ? '−' : ''}${Math.abs(r * 100).toFixed(1)}%`);
  const pa = (r) => (r == null ? '' : `${rate(r)} a year`);
  const yrs = (from, to) => { const y = (Date.parse(to) - Date.parse(from)) / (365.25 * 86400000); return y >= 1 ? `${y.toFixed(1)} years` : `${Math.max(1, Math.round(y * 12))} months`; };
  const whole = (p, cur) => fmt(Math.round((p || 0) / 100) * 100, cur).replace(/\.00$/, '');
  const signed = (p, cur) => `${p < 0 ? '−' : '+'}${whole(Math.abs(p), cur)}`;
  const short = (d) => fmtDate(d).replace(/ 20(\d\d)$/, ' ’$1');
  const sd = (d) => `<span title="${fmtDate(d)}">${short(d)}</span>`;
  const pounds = (p) => (p != null ? (p / 100).toFixed(2) : '');
  const range = () => sessionStorage.getItem('penRange') || 'all';
  const rangeFrom = (today) => { const r = RANGES.find((x) => x[0] === range()); if (!r || !r[2]) return null; const d = new Date(today); d.setFullYear(d.getFullYear() - r[2]); return d.toISOString().slice(0, 10); };
  const rangeSeg = () => `<div class="seg small">${RANGES.map(([k, l]) => `<button class="${range() === k ? 'on' : ''}" data-act="penRange" data-v="${k}">${l}</button>`).join('')}</div>`;
  const labelFor = (dates) => { const span = (Date.parse(dates[dates.length - 1]) - Date.parse(dates[0])) / 86400000; return dates.map((d) => (span <= 430 ? fmtDate(d).replace(/ 20\d\d$/, '') : monthLabel(d.slice(0, 7)).replace(/ 20(\d\d)/, ' ’$1'))); };
  actions.penRange = (el) => { sessionStorage.setItem('penRange', el.dataset.v); api.render(); };

  api.newPension = () => actions.penNew();
  api.editPension = (id) => actions.penEdit({ dataset: { id } });
  // One summary row on the Accounts screen
  api.pensionRow = (sub) => {
    const s = pensionSummary(L(), todayISO(), dob());
    const bits = [s.pots.length && `${s.pots.length} pot${s.pots.length === 1 ? '' : 's'}`, s.finals.length && `${s.finals.length} final salary, ${whole(s.yearlyTotal)} a year`].filter(Boolean).join(' · ');
    return `<div class="group-head"><h2>Pensions</h2><span>${fmt(sub)}</span></div>
      <ul class="list accts"><li><a href="#/pensions" class="row acct"><span class="mono" aria-hidden="true">P</span><span class="p"><b>All pensions</b><small>${bits}</small></span><span class="amt">${fmt(s.potTotal + s.cetvTotal)}<small class="per">${s.cetvTotal ? "incl. final salary" : "in pots"}</small></span></a></li></ul>`;
  };

  // ---------------- overview (Retirement › Pensions)
  // Retirement: one area, four tabs
  api.retireTabs = (on, extra = '') => `<header class="top"><h1>Retirement</h1>${extra}</header>
    <nav class="seg rt-tabs" aria-label="Retirement">${[['list', 'Pensions', '#/pensions'], ['plan', 'Plan', '#/target'], ['odds', 'Will it last?', '#/odds'], ['year', 'Each year', '#/retire']]
      .map(([k, t, h]) => `<a href="${h}" class="${on === k ? 'on' : ''}"${on === k ? ' aria-current="page"' : ''}>${t}</a>`).join('')}</nav>`;
  views.pensions = (arg) => {
    // the old Income and Tax tabs now live under Plan and Each year
    if (arg === 'income') { history.replaceState(null, '', '#/target'); return views.target(); }
    if (arg === 'tax') { history.replaceState(null, '', '#/retire'); return views.retire(); }
    const l = L(), today = todayISO(), d = dob();
    const s = pensionSummary(l, today, d);
    const ea = earliestAccess(typeof d === 'string' ? d : null);
    const add = '<button class="icon" data-act="penNew" aria-label="Add a pension">＋</button>';
    if (!s.list.length) {
      return `${api.retireTabs('list', add)}
        <section class="card"><p>Keep all your pensions together here, whoever runs them. Which kind do you want to add first?</p>
        <div class="pen-choose">${chooser()}</div></section>`;
    }
    const providers = new Set(s.list.map((x) => x.a.institution).filter(Boolean)).size;
    let potChart = '';
    if (s.pots.length) {
      const from = rangeFrom(today);
      const mode = sessionStorage.getItem('penMode') || 'each';
      const ps = potsSeries(l, s.pots.map((x) => x.a.id), today, from);
      if (ps.dates.length > 1) {
        const series = mode === 'total'
          ? [{ name: 'All pots', color: 'var(--series-line)', values: ps.dates.map((_, i) => ps.lines.reduce((a, line) => a + (line[i] || 0), 0)) }]
          : s.pots.map((x, k) => ({ name: x.a.name, color: POT_COLORS[k % POT_COLORS.length], values: ps.lines[k] }));
        const keys = mode === 'total' ? [{ name: 'All pots', color: 'var(--series-line)', v: s.potTotal }] : s.pots.map((x, k) => ({ name: x.a.name, color: POT_COLORS[k % POT_COLORS.length], v: x.value }));
        potChart = `<section class="card"><div class="report-head"><h2>Pot growth</h2>${rangeSeg()}</div>
          <div class="seg small center-seg"><button class="${mode === 'each' ? 'on' : ''}" data-act="penMode" data-v="each">Each pot</button><button class="${mode === 'total' ? 'on' : ''}" data-act="penMode" data-v="total">All together</button></div>
          ${api.chart((h) => multiLine(h, labelFor(ps.dates), series, { tips: ps.dates.map(fmtDate), totalTip: mode === 'each' }))}
          <ul class="pot-key">${keys.map((x) => `<li><i style="background:${x.color}"></i><span>${esc(x.name)}</span><b>${whole(x.v)}</b></li>`).join('')}</ul>
          <button class="primary wide" data-act="penQuick">Update pot values</button></section>`;
      } else potChart = `<section class="card"><button class="primary wide" data-act="penQuick">Update pot values</button><p class="foot">Add values on different dates to see how each pot grows.</p></section>`;
    }
    const potRow = (x) => {
      const mv = lastMove(l, x.a.id);
      const line2 = [esc(x.a.institution || ''), mv ? `<span class="${mv.gain < 0 ? 'neg' : 'pos'}">${pct(mv.pct)}</span> since ${short(mv.from)}` : x.last ? 'valued ' + short(x.last.date) : 'no value yet'].filter(Boolean).join(' · ');
      return `<li><a class="row acct" href="#/pension/${x.a.id}"><span class="p"><b>${esc(x.a.name)}${x.stale && x.last ? ' <i class="chip warn">old value</i>' : ''}</b><small>${line2}</small></span>
        <span class="amt">${whole(x.value, x.cur)}</span></a></li>`;
    };
    const dbRow = (x) => `<li><a class="row acct" href="#/pension/${x.a.id}"><span class="p"><b>${esc(x.a.name)}</b>
        <small>${x.yearly ? `${whole(x.yearly, x.cur)} a year ${x.basis}` : 'no statement yet'}</small></span>
        <span class="amt">${x.cetv ? whole(x.cetv.value, x.cur) : '—'}<small class="per">${x.cetv ? 'pot size' : 'no pot size'}</small></span></a></li>`;
    const stRow = (x) => `<li><a class="row acct" href="#/pension/${x.a.id}"><span class="p"><b>${esc(x.a.name)}</b><small>${x.access ? 'from ' + fmtDate(x.access) + (x.ageAtAccess != null ? ` (age ${x.ageAtAccess})` : '') : 'add your date of birth'}</small></span><span class="amt">${whole(x.yearly)}<small class="per">a year</small></span></a></li>`;
    const dobBit = typeof d !== 'string'
      ? `<section class="card slim dob-card"><label class="inline-field"><span><b>Your date of birth</b>: needed for ages, State Pension age and retirement income</span><input type="date" data-on="change" data-act="penDob" value=""></label></section>`
      : '';
    const eaNote = ea ? `<p class="foot pad">${ea.date <= today ? `You've been able to take a pension pot since ${fmtDate(ea.date)} (age ${ea.age}).` : `You can usually take a pension pot from ${fmtDate(ea.date)} (age ${ea.age}).`}${ea.window ? ' The minimum age rises from 55 to 57 on 6 April 2028, unless a scheme gives you a protected pension age.' : ''}</p>` : '';
    let body;
    {
      body = `${dobBit}${R.stateCta(s)}
        ${s.pots.length ? `<div class="group-head"><h2>Pots</h2><span>${whole(s.potTotal)}</span></div><ul class="list accts">${s.pots.map(potRow).join('')}</ul>` : ''}
        ${s.finals.length ? `<div class="group-head"><h2>Final salary</h2><span>${whole(s.yearlyTotal)} a year</span></div><ul class="list accts">${s.finals.map(dbRow).join('')}</ul>` : ''}
        ${s.states.length ? `<div class="group-head"><h2>State Pension</h2><span>${whole(s.stateYearly)} a year</span></div><ul class="list accts">${s.states.map(stRow).join('')}</ul>` : ''}
        ${potChart}
        ${typeof d === 'string' ? `<p class="foot pad dob-row">Date of birth ${fmtDate(d)} (age ${ageOn(d, today)}) <button class="link" data-act="penDobEdit">Change</button></p>` : ''}
        <label class="foot pad check-row"><input type="checkbox" data-on="change" data-act="penScot" ${l.settings?.scottish ? 'checked' : ''}> I pay Scottish income tax (Scottish rates on pensions and earnings; savings and dividends use UK rates)</label>`;
    }
    return `${api.retireTabs('list', add)}
      <section class="hero pen-hero">
        <div class="hero-label">All pensions</div><div class="hero-value">${whole(s.potTotal + s.cetvTotal)}</div>
        <div class="hero-sub">Pots ${whole(s.potTotal)}${s.finals.length ? ` · final salary ${s.cetvTotal ? whole(s.cetvTotal) : 'not valued'}` : ''}</div>
        ${s.finals.length || s.states.length ? `<div class="hero-sub">Guaranteed income: <b>${whole(s.yearlyTotal + s.stateYearly)} a year</b></div>` : ''}
      </section>
      ${body}${eaNote}${api.partnerPensions ? api.partnerPensions() : ''}`;
  };

  // ---------------- Each year: the yearly jobs, tax-free cash, allowance and estate
  views.retire = () => {
    const l = L(), today = todayISO();
    const s = pensionSummary(l, today, dob());
    const link = (href, title, sub, cls = '') => `<a class="card link-card${cls}" href="${href}"><span><b>${title}</b><small>${sub}</small></span><span class="chev">›</span></a>`;
    return `${api.retireTabs('year')}
      <nav class="ip-nav">
        ${api.reviewLink ? api.reviewLink() : ''}
        ${link('#/allowances', 'Allowances this tax year', 'ISA, pension, gains, dividends, savings and gifts, with what to do before 5 April')}
        ${link('#/target/check', 'Check the tax', "The app's working, to compare with HMRC's own calculator")}
        ${link('#/target/report', 'Plan report and adviser spreadsheet', 'One page to print or save as a PDF, or a CSV for an adviser')}
      </nav>
      ${s.list.length ? `${R.tfcCard(s)}${R.tfcValueCard ? R.tfcValueCard() : ''}${R.allowanceCard(s)}${R.estateCard(s)}
      <details class="card ip-older" data-fold="older-income"><summary><b>Annuities and other ways to take your pots</b><small class="ip-blk">Compare annuity and drawdown, phases and tax-free cash for each pot</small></summary>
        <p class="small">This view spreads each pot evenly to your end age, in today's money, to compare ways of taking it. Your income plan is the one to go by: it fills your target year by year, with tax, so its figures differ.</p>
        ${R.incomeCard(s)}</details>` : '<section class="card"><p class="small">Add your pensions on Retirement › Pensions to see tax-free cash, your allowance and what happens on death.</p></section>'}`;
  };
  actions.penMode = (el) => { sessionStorage.setItem('penMode', el.dataset.v); api.render(); };
  actions.penDob = (el) => { if (el.value) api.store.apply({ type: 'setSettings', settings: { dob: el.value, retire: { ...(L().settings?.retire || {}), birthYear: +el.value.slice(0, 4) } } }); };
  actions.penDobEdit = () => {
    const w = api.modal('Date of birth', `<form class="form"><label><span>Date of birth</span><input type="date" name="dob" value="${esc(dob() || '')}" required></label><div class="buttons"><button class="primary">Save</button></div></form>`);
    const form = $('form', w);
    form.addEventListener('submit', (e) => { e.preventDefault(); actions.penDob(form.dob); api.closeModal(); });
  };

  // Update several pots at once, e.g. after checking them online
  actions.penQuick = () => {
    const l = L(), today = todayISO();
    const pots = pensionSummary(l, today, dob()).pots;
    const wrap = api.modal('Update pot values', `<form class="form">
      <label><span>Date</span><input type="date" name="date" value="${today}" required></label>
      ${pots.map((x) => `<label><span>${esc(x.a.name)}<small class="hint-inline">${x.last ? `last ${whole(x.last.value, x.cur)} on ${fmtDate(x.last.date)}` : 'no value yet'}</small></span>
        <input name="v_${x.a.id}" inputmode="decimal" placeholder="Leave blank to skip"></label>`).join('')}
      <div class="buttons"><button class="primary">Save values</button></div></form>`);
    const form = $('form', wrap);
    form.addEventListener('submit', (e) => {
      e.preventDefault();
      const date = form.date.value || today;
      const ops = [];
      for (const x of pots) {
        const v = parseMoney(form['v_' + x.a.id].value);
        if (v == null) continue;
        const same = l.valuations.find((y) => y.account === x.a.id && y.date === date);
        ops.push({ type: 'upsertValuation', valuation: { id: same?.id || uid('v'), account: x.a.id, date, value: v, note: same?.note || '' } });
      }
      if (!ops.length) { api.closeModal(); return; }
      api.store.apply(...ops); api.closeModal(); api.toast(`${ops.length} value${ops.length === 1 ? '' : 's'} saved`);
    });
  };

  // ---------------- one pension
  views.pension = (id) => {
    const l = L(), a = accountById(l, id), today = todayISO();
    if (!a) return `<header><a href="#/pensions" class="back">‹ Pensions</a></header><p class="pad">That pension no longer exists.</p>`;
    const p = a.pension || {}, cur = currencyOf(l, id), db = kindOf(a) === 'db', state = kindOf(a) === 'state';
    const d = dob();
    if (state) {
      return `<header><a href="#/pensions" class="back">‹ Pensions</a><button class="link" data-act="penEdit" data-id="${id}">Edit</button></header>
        <h1 class="pad">${esc(a.name)}</h1>${R.stateBody(a)}
        ${p.notes ? `<section class="card"><div class="report-head"><h2>Notes</h2></div><p>${esc(p.notes)}</p></section>` : ''}`;
    }
    const body = (db ? dbBody(l, a, cur, today, d) + R.dbExtras(a) : potBody(l, a, cur, today) + R.potExtras(a));
    const st = statements(l, id), last = st[st.length - 1];
    const access = db ? dbStartDate(a, dbGrowth(l, id).latest, d) : p.accessDate;
    const age = ageOn(d, access);
    const reminders = [];
    if (!last) reminders.push(`Add a ${db ? 'statement' : 'value'} from your latest statement or online account.`);
    else if ((Date.parse(today) - Date.parse(last.date)) / 86400000 > 400) reminders.push(`The last ${db ? 'statement' : 'value'} is from ${fmtDate(last.date)}. Your provider should send a statement every year.`);
    if (!p.wishDate) reminders.push('Record when you last told the provider who should get this pension if you die (an expression of wish or nomination).');
    else if ((Date.parse(today) - Date.parse(p.wishDate)) / 86400000 > 5 * 365) reminders.push(`Your nomination was last updated ${fmtDate(p.wishDate)}. Worth checking it still says what you want.`);
    if (!access) reminders.push(db ? 'Add a statement with the age or date its estimate is for, or the scheme\'s normal pension date in its details.' : 'Add the date you plan to take this pension.');
    else if (!db && age != null && age < 57 && access >= '2028-04-06') reminders.push('The minimum pension age rises to 57 on 6 April 2028, so this date may be too early unless the scheme gives you a protected pension age.');
    const det = [
      [db ? 'Scheme' : 'Provider', esc(a.institution || '')], [db ? 'Member number' : 'Policy number', esc(a.accountNumber || '')], ['Employer', esc(p.employer || '')],
      [db ? 'Normal pension date' : 'Plan to take it from', p.accessDate ? `${fmtDate(p.accessDate)}${ageOn(d, p.accessDate) != null ? ` (age ${ageOn(d, p.accessDate)})` : ''}` : ''],
      ...(db ? [['How it increases', esc(p.indexation || '')], ["Spouse's or partner's pension", p.spouse ? esc(p.spouse) + '%' : '']]
        : [['Tax relief', a.ras ? 'Added by the provider (relief at source)' : 'Paid gross or through salary'], ['Yearly charges', p.charge ? esc(p.charge) + '%' : ''], ['Investments', esc(p.funds || '')]]),
      ['Nomination last updated', p.wishDate ? fmtDate(p.wishDate) : ''], ['Website', p.website ? `<a href="${esc(/^https?:/.test(p.website) ? p.website : 'https://' + p.website)}" target="_blank" rel="noopener">${esc(p.website.replace(/^https?:\/\//, ''))}</a>` : ''],
      ['Phone', p.phone ? `<a href="tel:${esc(p.phone.replace(/\s/g, ''))}">${esc(p.phone)}</a>` : ''], ['Notes', esc(p.notes || '')],
    ].filter(([, v]) => v);
    return `<header><a href="#/pensions" class="back">‹ Pensions</a><button class="link" data-act="penEdit" data-id="${id}">Edit</button></header>
      <h1 class="pad">${esc(a.name)}</h1>
      <p class="pad sub">${[PENSION_KINDS[kindOf(a)], p.status && PENSION_STATUS[p.status], a.closed && 'Closed'].filter(Boolean).map((x) => `<i class="chip">${x}</i>`).join(' ')}</p>
      ${body}
      ${reminders.length ? `<section class="card"><div class="report-head"><h2>To do</h2></div><ul class="todo">${reminders.map((r) => `<li>${r}</li>`).join('')}</ul></section>` : ''}
      ${det.length ? `<section class="card"><div class="report-head"><h2>Details</h2></div><dl class="pen-details">${det.map(([k, v]) => `<dt>${k}</dt><dd>${v}</dd>`).join('')}</dl></section>` : ''}
      <ul class="list"><li><a class="row" href="#/acct/${id}"><span>Payments in and out</span><span>›</span></a></li></ul>`;
  };

  function potBody(l, a, cur, today) {
    const id = a.id, g = potGrowth(l, id), st = g.vals, last = st[st.length - 1], o = g.overall;
    const now = valueOf(l, id, today), mv = lastMove(l, id);
    const series = growthSeries(l, id, today, { from: rangeFrom(today) });
    const chart = series.length > 1 ? `<div class="report-head chart-head"><div class="legend"><span><i style="background:var(--series-in)"></i>Value</span><span><i style="background:var(--series-out)"></i>Paid in</span></div>${rangeSeg()}</div>
      ${api.chart((h) => multiLine(h, labelFor(series.map((x) => x.date)), [{ name: 'Value', color: 'var(--series-in)', values: series.map((x) => x.value) }, { name: 'Starting value + paid in', color: 'var(--series-out)', values: series.map((x) => x.paid) }], { tips: series.map((x) => fmtDate(x.date)) }))}
      <p class="foot">The gap between the lines is growth. Lines run straight between values.</p>` : st.length === 1 ? '<p class="small">Add another value on a later date to see a growth graph and a yearly growth rate.</p>' : '';
    const table = st.length ? `<details class="vals" ${st.length <= 6 ? 'open' : ''}><summary>All values (${st.length})</summary><div class="tbl-wrap"><table class="tbl pen-tbl"><thead><tr><th>Date</th><th>Value</th><th>Paid in</th><th>Growth</th><th>A year</th></tr></thead><tbody>
      ${[...st].reverse().map((v) => { const per = g.periods.find((x) => x.to === v.date);
        return `<tr data-act="penVal" data-id="${v.id}"><td>${sd(v.date)}${v.attachments?.length ? ' <small aria-label="has a statement attached">📎</small>' : ''}</td><td>${whole(v.value, cur)}</td><td>${per ? whole(per.paid, cur) : ''}</td><td>${per ? `<span class="${per.gain < 0 ? 'neg' : 'pos'}">${signed(per.gain, cur)}</span>` : ''}</td><td>${per ? (per.pa != null ? rate(per.pa) : pct(per.pct) + '<small>*</small>') : '<small>start</small>'}</td></tr>`; }).join('')}</tbody></table></div>
      <p class="foot">Tap a row to change or delete it. * Gaps under about six months show the change, not a yearly rate.</p></details>` : '';
    return `<section class="card panel">
      <div class="stat-row"><div><span>Value now</span><b>${fmt(now, cur)}</b><small class="small">${last ? `${fmtDate(last.date)}${now !== last.value ? ' + payments since' : ''}` : 'no value yet'}</small></div>
        ${mv ? `<div><span>Since ${short(mv.from)}</span><b class="${mv.gain < 0 ? 'neg' : 'pos'}">${pct(mv.pct)}</b><small class="small">${signed(mv.gain, cur)} growth</small></div>` : ''}
        ${o ? `<div><span>Growth a year</span><b class="${o.gain < 0 ? 'neg' : 'pos'}">${o.pa != null ? rate(o.pa) : pct(o.pct)}</b><small class="small">over ${yrs(o.from, o.to)}</small></div>` : ''}</div>
      <button class="primary wide" data-act="penValNew" data-id="${id}">Update value</button>
      <label class="btn wide pi-pick">Import a statement (PDF or screenshot)<input type="file" accept="application/pdf,image/*" data-on="change" data-act="piFile" data-id="${id}" hidden></label>
      ${chart}
      ${o ? `<p class="small">From ${whole(o.start, cur)} on ${fmtDate(o.from)} to ${whole(o.end, cur)} on ${fmtDate(o.to)}: ${whole(Math.abs(o.paid), cur)} ${o.paid < 0 ? 'taken out' : 'paid in'}${a.ras && o.paid > 0 ? ' (with tax relief)' : ''} and ${signed(o.gain, cur)} growth. The yearly rate allows for when the money went in, like a savings rate.</p>` : ''}
      ${table}</section>`;
  }

  function dbBody(l, a, cur, today, d) {
    const id = a.id, g = dbGrowth(l, id), latest = g.latest;
    const start = dbStartDate(a, latest, d), age = ageOn(d, start);
    const cetv = g.cetv[g.cetv.length - 1];
    const all = statements(l, id);
    const series = growthSeries(l, id, today);
    const chart = series.length > 1 ? `<h3 class="sub-h">Estimated pension a year, ${latest ? basisLabel(latest) : ''}</h3>
      ${api.chart((h) => multiLine(h, labelFor(series.map((x) => x.date)), [{ name: 'Pension a year', color: 'var(--series-in)', values: series.map((x) => x.value) }], { tips: series.map((x) => fmtDate(x.date)), height: 180 }))}` : '';
    const cchart = g.cetv.length > 1 ? `<h3 class="sub-h">Pot size (transfer value)</h3>
      ${api.chart((h) => multiLine(h, g.cetv.map((v) => short(v.date)), [{ name: 'Transfer value', color: 'var(--series-line)', values: g.cetv.map((v) => v.value) }], { tips: g.cetv.map((v) => fmtDate(v.date)), height: 160 }))}` : '';
    const table = all.length ? `<details class="vals" ${all.length <= 6 ? 'open' : ''}><summary>All statements (${all.length})</summary><div class="tbl-wrap"><table class="tbl pen-tbl"><thead><tr><th>Date</th><th>Estimate</th><th>Lump</th><th>Pot size</th></tr></thead><tbody>
      ${[...all].reverse().map((v) => `<tr data-act="penVal" data-id="${v.id}"><td>${sd(v.date)}${v.attachments?.length ? ' <small aria-label="has a statement attached">📎</small>' : ''}</td><td>${v.pension ? `${whole(v.pension, cur)}<small> ${v.atAge ? 'at ' + v.atAge : v.atDate ? 'from ' + short(v.atDate) : ''}</small>` : '—'}</td><td>${v.lump ? whole(v.lump, cur) : '—'}</td><td>${v.value != null ? whole(v.value, cur) : '—'}</td></tr>`).join('')}</tbody></table></div>
      <p class="foot">Tap a row to change or delete it.</p></details>` : '';
    const growthStat = g.overall ? `<div><span>Pension growth</span><b class="${g.overall.change < 0 ? 'neg' : 'pos'}">${g.overall.pa != null ? rate(g.overall.pa) : pct(g.overall.change / g.overall.start)}</b><small class="small">${g.overall.pa != null ? 'a year, ' : ''}over ${yrs(g.overall.from, g.overall.to)}</small></div>` : '';
    return `<section class="card panel">
      ${latest ? `<div class="stat-row"><div><span>Estimated pension</span><b>${fmt(latest.pension, cur)}<small> a year</small></b><small class="small">${basisLabel(latest)}${start && !latest.atDate ? ` · ${fmtDate(start)}` : ''}${age != null && !latest.atAge ? ` (age ${age})` : ''}</small></div>
        ${latest.lump ? `<div><span>Lump sum</span><b>${fmt(latest.lump, cur)}</b></div>` : ''}</div>` : '<p>No estimate yet. Add the figures from your latest statement.</p>'}
      ${cetv || growthStat ? `<div class="stat-row">${cetv ? `<div><span>Pot size (transfer value)</span><b>${fmt(cetv.value, cur)}</b><small class="small">${fmtDate(cetv.date)}${g.cetvGrowth?.pa != null ? ` · ${pa(g.cetvGrowth.pa)}` : ''}</small></div>` : ''}${growthStat}</div>` : ''}
      <button class="primary wide" data-act="penValNew" data-id="${id}">Add statement</button>
      <label class="btn wide pi-pick">Import a statement (PDF or screenshot)<input type="file" accept="application/pdf,image/*" data-on="change" data-act="piFile" data-id="${id}" hidden></label>
      ${chart}${cchart}
      ${g.all.length > g.st.length ? `<p class="foot">Growth compares estimates ${latest ? basisLabel(latest) : ''} only. Estimates for other ages or dates are in the list.</p>` : ''}
      ${table}</section>`;
  }

  // ---------------- add or edit a pension
  function chooser() {
    return `<button class="pen-card" data-act="penKind" data-k="dc"><b>Pension pot</b><span>A personal pension, SIPP or most workplace pensions. Money is invested and its value goes up and down. You record its value whenever you check it.</span></button>
      <button class="pen-card" data-act="penKind" data-k="db"><b>Final salary</b><span>Also called defined benefit or career average. It promises a yearly income from a set age. You record the estimated yearly pension, lump sum and pot size (transfer value) from each statement.</span></button>
      ${L().accounts.some((a) => a.type === 'pension' && kindOf(a) === 'state') ? '' : '<button class="pen-card" data-act="penKind" data-k="state"><b>State Pension</b><span>Paid by the government from State Pension age. You record the weekly forecast from gov.uk/check-state-pension.</span></button>'}`;
  }
  actions.penNew = () => {
    const w = api.modal('Add a pension', `<div class="form"><p>Which kind of pension is it?</p><div class="pen-choose">${chooser()}</div><p class="hint">Not sure? A statement showing the value of your fund is a pension pot. One showing the yearly pension you'll get from a certain age is final salary.</p></div>`);
    $$('.pen-card', w).forEach((b) => b.addEventListener('click', () => actions.penKind(b)));
  };
  let newOwner;
  actions.penNewFor = (el) => { newOwner = el.dataset.owner || undefined; actions.penNew(); };
  actions.penKind = (el) => { api.closeModal(); const owner = newOwner; newOwner = undefined; if (el.dataset.k === 'state') { actions.stateNew({ dataset: { owner } }); return; } penForm({ id: uid('a'), type: 'pension', opening: 0, owner, pension: { kind: el.dataset.k, status: 'active' } }, true); };
  actions.penEdit = (el) => penForm(JSON.parse(JSON.stringify(accountById(L(), el.dataset.id))), false);

  const stateForm = (a) => {
    const p = a.pension || {};
    const w = api.modal('State Pension', `<form class="form">
      <label><span>Name</span><input name="name" value="${esc(a.name || 'State Pension')}"></label>
      ${api.ownerField ? api.ownerField(a) : ''}
      <label><span>State Pension age date (leave blank to work it out)</span><input type="date" name="accessDate" value="${esc(p.accessDate || '')}"></label>
      <div class="two"><label><span>Yearly increase</span><select name="incMode">${Object.entries(INCREASE_MODES).map(([m, t]) => `<option value="${m}" ${(p.incMode || 'cpi') === m ? 'selected' : ''}>${t}</option>`).join('')}</select></label>
      <label><span>Cap or rate %</span><input name="incRate" inputmode="decimal" value="${esc(p.incRate || '')}"></label></div>
      <label><span>Notes</span><textarea name="notes" rows="3">${esc(p.notes || '')}</textarea></label>
      <div class="buttons"><button type="button" class="danger" data-del>Delete</button><button class="primary">Save</button></div></form>`);
    const form = $('form', w);
    $('[data-del]', form).addEventListener('click', () => { api.closeModal(); api.deleteAccount?.(a.id); });
    form.addEventListener('submit', (e) => { e.preventDefault(); api.store.apply({ type: 'upsertAccount', account: { ...a, name: form.name.value.trim() || 'State Pension', owner: api.ownerValue ? api.ownerValue(form, a) : a.owner, pension: { ...p, kind: 'state', accessDate: form.accessDate.value, notes: form.notes.value.trim(), incMode: form.incMode.value, incRate: form.incRate.value.trim() } } }); api.closeModal(); });
  };
  const penForm = (a, isNew) => {
    const p = a.pension || { kind: 'dc', status: 'active' };
    if (p.kind === 'state') { stateForm(a); return; }
    const db = p.kind === 'db';
    const wrap = api.modal(isNew ? (db ? 'Add a final salary pension' : 'Add a pension pot') : (db ? 'Final salary pension' : 'Pension pot'), `<form class="form pen-form">
      <label><span>Name</span><input name="name" required value="${esc(a.name || '')}" placeholder="${db ? 'e.g. Company pension scheme' : 'e.g. Aviva workplace pension'}"></label>
      <label><span>${db ? 'Scheme or administrator' : 'Provider'}</span><input name="institution" value="${esc(a.institution || '')}" placeholder="${db ? 'e.g. Teachers’ Pension Scheme' : 'e.g. Aviva, Royal London, AJ Bell'}"></label>
      <label><span>${db ? 'Member number' : 'Policy number'}</span><input name="accountNumber" value="${esc(a.accountNumber || '')}"></label>
      ${api.ownerField ? api.ownerField(a) : ''}
      <label><span>Status</span><select name="status">${Object.entries(PENSION_STATUS).map(([k, v]) => `<option value="${k}" ${p.status === k ? 'selected' : ''}>${v}</option>`).join('')}</select></label>
      <label><span>Employer${db ? '' : ' (for a workplace pension)'}</span><input name="employer" value="${esc(p.employer || '')}"></label>
      <label><span>${db ? 'Normal pension date' : 'Date you plan to take it'}</span><input type="date" name="accessDate" value="${esc(p.accessDate || '')}"></label>
      <p class="hint">${db ? 'The date the scheme pays a full pension. Each statement can also give estimates for other ages.' : 'Usually no earlier than age 57 from April 2028.'}</p>
      ${db ? `<label><span>How the pension increases</span><input name="indexation" value="${esc(p.indexation || '')}" placeholder="e.g. CPI capped at 5%"></label>
        <div class="two"><label><span>Yearly increase once paid</span><select name="incMode">${Object.entries(INCREASE_MODES).map(([m, t]) => `<option value="${m}" ${(p.incMode || 'cpi') === m ? 'selected' : ''}>${t}</option>`).join('')}</select></label>
        <label><span>Cap or rate %</span><input name="incRate" inputmode="decimal" value="${esc(p.incRate || '')}" placeholder="e.g. 5"></label></div>
        <p class="hint">From your scheme booklet, e.g. “CPI, capped at 5%” is “With inflation, up to a cap” with 5.</p>
        <label><span>Spouse's or partner's pension %</span><input name="spouse" inputmode="decimal" value="${esc(p.spouse || '')}" placeholder="e.g. 50"></label>
        <div class="two"><label><span>Cut for each year early %</span><input name="earlyFactor" inputmode="decimal" value="${esc(p.earlyFactor || '')}" placeholder="4"></label>
        <label><span>Increase for each year late %</span><input name="lateFactor" inputmode="decimal" value="${esc(p.lateFactor || '')}" placeholder="5"></label></div>
        <label><span>Age you plan to take it (for retirement income)</span><input name="takeAge" inputmode="numeric" value="${esc(p.takeAge || '')}" placeholder="Leave blank for the normal date"></label>`
        : `<label class="check"><input type="checkbox" name="ras" ${a.ras ? 'checked' : ''}> The provider adds basic-rate tax relief to my payments (relief at source, as with most personal pensions and SIPPs)</label>
        <label class="check"><input type="checkbox" name="tfc" ${p.tfc === false ? '' : 'checked'}> Take tax-free cash from this pot (usually a quarter)</label>
        <label><span>Growth a year % for this pot (leave blank to use the plan's)</span><input name="growth" inputmode="decimal" value="${esc(p.growth ?? '')}"></label>
        <label><span>Yearly charges %</span><input name="charge" inputmode="decimal" value="${esc(p.charge || '')}" placeholder="e.g. 0.45"></label>
        <label><span>Investments</span><input name="funds" value="${esc(p.funds || '')}" placeholder="e.g. Default lifestyle fund"></label>
        <label><span>Paid in each month, including employer and tax relief £</span><input name="contrib" inputmode="decimal" value="${p.contrib != null && p.contrib !== '' ? (p.contrib / 100).toFixed(2) : ''}" placeholder="Leave blank to use the last year's average"></label>
        <label><span>Date you first took taxable money from any pot (if you have)</span><input type="date" name="flexiDate" value="${esc(p.flexiDate || '')}"></label>
        <p class="hint">From that date the lower money purchase annual allowance applies to payments into pots.</p>`}
      <label><span>Nomination last updated</span><input type="date" name="wishDate" value="${esc(p.wishDate || '')}"></label>
      <p class="hint">When you last told the scheme who should get the pension if you die (expression of wish).</p>
      <label><span>Website</span><input name="website" inputmode="url" value="${esc(p.website || '')}"></label>
      <label><span>Phone</span><input name="phone" inputmode="tel" value="${esc(p.phone || '')}"></label>
      <label><span>Notes</span><textarea name="notes" rows="3">${esc(p.notes || '')}</textarea></label>
      ${isNew ? (db ? '<p class="hint">Next you can add the estimate from your latest statement.</p>' : `<div class="two"><label><span>Value now £ (optional)</span><input name="first" inputmode="decimal"></label><label><span>On</span><input type="date" name="firstDate" value="${todayISO()}"></label></div>`)
        : `<label class="check"><input type="checkbox" name="closed" ${a.closed ? 'checked' : ''}> Closed (transferred out or fully taken)</label>
        <button type="button" class="link" data-switch>Set up wrongly? Change to a ${db ? 'pension pot' : 'final salary pension'}</button>`}
      <div class="buttons">${isNew ? '' : '<button type="button" class="danger" data-del>Delete</button>'}<button class="primary">Save</button></div></form>`);
    const form = $('form', wrap);
    $('[data-switch]', form)?.addEventListener('click', () => {
      if (!confirm(`Change ${a.name} to a ${db ? 'pension pot' : 'final salary pension'}? Its valuations are kept.`)) return;
      api.store.apply({ type: 'upsertAccount', account: { ...a, pension: { ...p, kind: db ? 'dc' : 'db' } } }); api.closeModal();
    });
    $('[data-del]', form)?.addEventListener('click', () => { api.closeModal(); api.deleteAccount?.(a.id); });
    form.addEventListener('submit', (e) => {
      e.preventDefault();
      const v = (n) => (form[n]?.value || '').trim();
      const acc = {
        ...a, type: 'pension', name: v('name'), institution: v('institution'), accountNumber: v('accountNumber'), opening: a.opening || 0, taxFree: true,
        closed: isNew ? false : form.closed.checked, ras: !db && !!form.ras?.checked, owner: api.ownerValue ? api.ownerValue(form, a) : a.owner,
        pension: { ...p, kind: p.kind, status: v('status'), employer: v('employer'), accessDate: v('accessDate'), wishDate: v('wishDate'), website: v('website'), phone: v('phone'), notes: v('notes'),
          ...(db ? { indexation: v('indexation'), spouse: v('spouse'), incMode: v('incMode') || 'cpi', incRate: v('incRate'), earlyFactor: v('earlyFactor'), lateFactor: v('lateFactor'), takeAge: v('takeAge') }
            : { tfc: !!form.tfc?.checked, growth: v('growth'), charge: v('charge'), funds: v('funds'), contrib: v('contrib') === '' ? '' : parseMoney(v('contrib')), flexiDate: v('flexiDate'), tfcTaken: p.tfcTaken || 0 }) },
      };
      const ops = [{ type: 'upsertAccount', account: acc }];
      const first = isNew && !db ? parseMoney(v('first')) : null;
      if (first) ops.push({ type: 'upsertValuation', valuation: { id: uid('v'), account: acc.id, date: v('firstDate') || todayISO(), value: first, note: '' } });
      api.store.apply(...ops);
      api.closeModal();
      if (isNew) { location.hash = '#/pension/' + acc.id; if (db) setTimeout(() => valForm({ id: uid('v'), account: acc.id, date: todayISO(), value: null }, true), 300); }
    });
  };

  // ---------------- values and statements
  const valForm = (v, isNew) => {
    const a = accountById(L(), v.account), db = kindOf(a) === 'db';
    const basis = v.atAge ? 'age' : v.atDate ? 'date' : 'npd';
    const wrap = api.modal(db ? (isNew ? 'Add statement' : 'Statement') : (isNew ? 'Update value' : 'Value'), `<form class="form">
      <label><span>${db ? 'Statement date' : 'Value on'}</span><input type="date" name="date" required value="${esc(v.date)}"></label>
      ${db ? `<fieldset class="basis"><legend>The estimate is for a pension starting</legend>
          <div class="seg"><label><input type="radio" name="basis" value="npd" ${basis === 'npd' ? 'checked' : ''}><span>Normal date</span></label><label><input type="radio" name="basis" value="age" ${basis === 'age' ? 'checked' : ''}><span>At an age</span></label><label><input type="radio" name="basis" value="date" ${basis === 'date' ? 'checked' : ''}><span>On a date</span></label></div>
          <label class="b-age"><span>Age</span><input name="atAge" inputmode="numeric" value="${esc(v.atAge || '')}" placeholder="e.g. 65"></label>
          <label class="b-date"><span>Date</span><input type="date" name="atDate" value="${esc(v.atDate || '')}"></label></fieldset>
        <label><span>Estimated pension a year £</span><input name="pension" inputmode="decimal" value="${pounds(v.pension)}"></label>
        <label><span>Lump sum £ (if paid as well, or the most you can take)</span><input name="lump" inputmode="decimal" value="${pounds(v.lump)}"></label>
        <label><span>Pot size: transfer value £ (optional)</span><input name="value" inputmode="decimal" value="${pounds(v.value)}"></label>
        <p class="hint">The transfer value (CETV) is what the scheme would pay to move your pension elsewhere, and it counts towards your net worth. For growth, use the same kind of estimate each year. If a statement gives estimates for several ages, add each as its own statement with the same date.</p>`
        : `<label class="big"><span class="cur-sym">£</span><input name="value" inputmode="decimal" required value="${pounds(v.value)}" placeholder="0.00"></label>
        <p class="hint">The value from your statement or online account on that date.</p>`}
      <label><span>Note</span><input name="note" value="${esc(v.note || '')}" placeholder="${db ? 'e.g. Annual benefit statement' : 'e.g. Checked online'}"></label>
      <div class="buttons">${isNew ? '' : '<button type="button" class="danger" data-del>Delete</button>'}<button class="primary">Save</button></div></form>`);
    const form = $('form', wrap);
    const getAtts = R.attachField(form, v);
    const sync = () => { if (!db) return; const b = form.basis.value; $('.b-age', form).hidden = b !== 'age'; $('.b-date', form).hidden = b !== 'date'; };
    $$('input[name=basis]', form).forEach((r) => r.addEventListener('change', sync)); sync();
    $('[data-del]', form)?.addEventListener('click', () => { if (confirm('Delete this ' + (db ? 'statement?' : 'value?'))) { api.store.apply({ type: 'deleteValuation', id: v.id }); api.closeModal(); } });
    form.addEventListener('submit', (e) => {
      e.preventDefault();
      const value = parseMoney(form.value.value);
      const rec = { id: v.id, account: v.account, date: form.date.value, note: form.note.value.trim(), value: value == null ? null : value };
      const atts = getAtts(); if (atts.length) rec.attachments = atts;
      if (db) {
        rec.pension = parseMoney(form.pension.value) || 0; rec.lump = parseMoney(form.lump.value) || 0;
        const b = form.basis.value;
        if (b === 'age') { rec.atAge = parseInt(form.atAge.value, 10) || null; if (!rec.atAge) { alert('Enter the age the estimate is for'); return; } }
        if (b === 'date') { rec.atDate = form.atDate.value || null; if (!rec.atDate) { alert('Enter the date the estimate is for'); return; } }
        if (!rec.pension && rec.value == null) { alert('Enter the estimated pension or the transfer value'); return; }
      } else if (value == null) { alert('Enter the value'); return; }
      api.store.apply({ type: 'upsertValuation', valuation: rec });
      api.closeModal();
    });
  };
  actions.penValNew = (el) => valForm({ id: uid('v'), account: el.dataset.id, date: todayISO(), value: null }, true);
  actions.penVal = (el) => valForm({ ...L().valuations.find((v) => v.id === el.dataset.id) }, false);
}
