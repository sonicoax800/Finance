// Pensions section: every pension pot and final salary scheme, valuations, growth and dates.
import { uid, fmt, fmtDate, todayISO, parseMoney, accountById, currencyOf } from './ledger.js';
import { multiLine, monthLabel } from './charts.js';
import {
  PENSION_KINDS, PENSION_STATUS, pensionSummary, potGrowth, dbGrowth, growthSeries, statements, kindOf, ageOn, earliestAccess,
} from './pension.js';
import { valueOf } from './invest.js';

export function installPension(api) {
  const { esc, $, $$, actions, views } = api;
  const L = () => api.L;
  const dob = () => L().settings?.dob || L().settings?.retire?.birthYear || null;
  const pct = (r, dp = 1) => (r == null || !isFinite(r) ? '—' : `${r >= 0 ? '' : '−'}${Math.abs(r * 100).toFixed(dp)}%`);
  const pa = (r) => (r == null ? '' : `${pct(r)} a year`);
  const yrs = (from, to) => { const y = (Date.parse(to) - Date.parse(from)) / (365.25 * 86400000); return y >= 1 ? `${y.toFixed(1)} years` : `${Math.round(y * 12)} months`; };
  const whole = (p, cur) => fmt(Math.round((p || 0) / 100) * 100, cur).replace(/\.00$/, '');
  const sd = (d) => `<span title="${fmtDate(d)}">${monthLabel(d.slice(0, 7)).replace(/ 20(\d\d)$/, ' ’$1')}</span>`;
  const pounds = (p) => (p != null ? (p / 100).toFixed(2) : '');

  api.moreItems.push({ html: () => `<li><a class="row" href="#/pensions"><span>Pensions</span><span>›</span></a></li>` });

  // ---------------- overview
  views.pensions = () => {
    const l = L(), today = todayISO(), d = dob();
    const s = pensionSummary(l, today, d);
    const ea = earliestAccess(typeof d === 'string' ? d : null);
    const row = (x) => {
      const p = x.a.pension || {};
      const figure = x.db ? `${fmt(x.yearly, x.cur)}<small>a year</small>` : fmt(x.value || 0, x.cur);
      const bits = [esc(x.a.institution || ''), x.last ? 'as at ' + fmtDate(x.last.date) : 'no valuation yet', x.growth != null ? pa(x.growth) : ''].filter(Boolean).join(' · ');
      return `<li><a class="row acct" href="#/pension/${x.a.id}"><span class="p"><b>${esc(x.a.name)}</b>
        <small>${bits}</small>
        <small>${p.status ? `<i class="chip">${PENSION_STATUS[p.status]}</i> ` : ''}${x.stale && x.last ? '<i class="chip warn">valuation over a year old</i>' : ''}</small></span>
        <span class="amt pen-amt">${figure}</span></a></li>`;
    };
    const timeline = s.timeline.length ? `<section class="card"><h2>When you can take them</h2>
      <ul class="pen-time">${s.timeline.map((x) => `<li><span class="pt-date">${fmtDate(x.access)}${x.ageAtAccess != null ? `<small>age ${x.ageAtAccess}</small>` : ''}</span>
        <span class="pt-name"><a href="#/pension/${x.a.id}">${esc(x.a.name)}</a><small>${x.db ? `${fmt(x.yearly, x.cur)} a year${x.lump ? ` + ${fmt(x.lump, x.cur)} lump sum` : ''}` : `${fmt(x.value || 0, x.cur)} today`}</small></span>
        ${x.access <= today ? '<i class="chip soon">now</i>' : ''}</li>`).join('')}</ul>
      ${ea ? `<p class="foot">${ea.date <= today ? `You've been able to take a pension pot since ${fmtDate(ea.date)} (age ${ea.age}).` : `You can usually take a pension pot from ${fmtDate(ea.date)} (age ${ea.age}).`}${ea.window ? ` The minimum age rises from 55 to 57 on 6 April 2028, so if you take nothing by 5 April 2028 you'll wait until 57, unless a scheme gives you a protected pension age.` : ''}</p>` : ''}</section>` : '';
    return `<header><a href="#/" class="back">‹ Accounts</a><span class="hdr-acts"><a class="link" href="#/help/pensions">Help</a><button class="icon" data-act="penNew" aria-label="Add a pension">＋</button></span></header>
      <h1 class="pad">Pensions</h1>
      ${s.list.length ? `<section class="hero pen-hero">
        <div class="hero-label">Pension pots</div><div class="hero-value">${fmt(s.potTotal)}</div>
        ${s.finals.length ? `<div class="hero-sub">Final salary: <b>${fmt(s.yearlyTotal)} a year</b>${s.cetvTotal ? ` · transfer values ${fmt(s.cetvTotal)}` : ''}</div>` : ''}
        <div class="hero-sub">${s.list.length} pension${s.list.length === 1 ? '' : 's'}${new Set(s.list.map((x) => x.a.institution).filter(Boolean)).size ? ` with ${new Set(s.list.map((x) => x.a.institution).filter(Boolean)).size} provider${new Set(s.list.map((x) => x.a.institution).filter(Boolean)).size === 1 ? '' : 's'}` : ''}</div>
      </section>` : `<section class="card"><p>Add each pension you have, whether it's a pot (personal, SIPP or workplace) or a final salary scheme. Record valuations from statements and the app shows how each one is growing and when you can take it.</p><button class="primary" data-act="penNew">Add a pension</button></section>`}
      ${typeof d !== 'string' ? `<section class="card slim"><label class="inline-field"><span>Your date of birth, to show your age at each date</span><input type="date" data-on="change" data-act="penDob" value=""></label></section>` : ''}
      ${s.pots.length ? `<div class="group-head"><h2>Pension pots</h2><span>${fmt(s.potTotal)}</span></div><ul class="list accts">${s.pots.map(row).join('')}</ul>` : ''}
      ${s.finals.length ? `<div class="group-head"><h2>Final salary</h2><span>${fmt(s.yearlyTotal)} a year</span></div><ul class="list accts">${s.finals.map(row).join('')}</ul>` : ''}
      ${timeline}
      ${s.list.length && s.list.some((x) => !x.access) ? '<p class="foot pad">Add the date you can take each pension (in its details) to see them on a timeline.</p>' : ''}
      ${typeof d === 'string' ? `<p class="foot pad">Date of birth ${fmtDate(d)}. <button class="link" data-act="penDobClear">Change</button></p>` : ''}`;
  };
  actions.penDob = (el) => { if (el.value) api.store.apply({ type: 'setSettings', settings: { dob: el.value, retire: { ...(L().settings?.retire || {}), birthYear: +el.value.slice(0, 4) } } }); };
  actions.penDobClear = () => api.store.apply({ type: 'setSettings', settings: { dob: null } });

  // ---------------- one pension
  views.pension = (id) => {
    const l = L(), a = accountById(l, id), today = todayISO();
    if (!a) return `<header><a href="#/pensions" class="back">‹ Pensions</a></header><p class="pad">That pension no longer exists.</p>`;
    const p = a.pension || {}, cur = currencyOf(l, id), db = kindOf(a) === 'db';
    const st = statements(l, id);
    const last = st[st.length - 1];
    const d = dob(), age = ageOn(d, p.accessDate);
    const series = growthSeries(l, id, today);
    let figures, table;
    if (db) {
      const g = dbGrowth(l, id);
      const cetv = [...st].reverse().find((v) => v.value != null);
      figures = `<div class="stat-row"><div><span>Pension a year</span><b>${fmt(last?.pension || 0, cur)}</b><small class="small">${last ? 'statement ' + fmtDate(last.date) : 'no statement yet'}</small></div>
        ${last?.lump ? `<div><span>Lump sum</span><b>${fmt(last.lump, cur)}</b></div>` : ''}
        ${cetv ? `<div><span>Transfer value</span><b>${fmt(cetv.value, cur)}</b><small class="small">${fmtDate(cetv.date)}</small></div>` : ''}</div>
        ${g.overall ? `<div class="stat-row"><div><span>Growth of the pension</span><b class="${g.overall.change < 0 ? 'neg' : 'pos'}">${pa(g.overall.pa) || pct(g.overall.change / g.overall.start)}</b><small class="small">${fmt(g.overall.start, cur)} to ${fmt(g.overall.end, cur)} a year over ${yrs(g.overall.from, g.overall.to)}</small></div></div>` : ''}`;
      table = st.length ? `<table class="tbl pen-tbl"><thead><tr><th>Date</th><th>Pension</th><th>Lump</th><th>Transfer</th><th>Growth</th></tr></thead><tbody>
        ${[...st].reverse().map((v, i, arr) => { const prev = arr[i + 1]; const per = prev ? g.periods.find((x) => x.to === v.date) : null;
          return `<tr data-act="penVal" data-id="${v.id}"><td>${sd(v.date)}</td><td>${v.pension ? whole(v.pension, cur) : '—'}</td><td>${v.lump ? whole(v.lump, cur) : '—'}</td><td>${v.value != null ? whole(v.value, cur) : '—'}</td><td>${per ? (per.pa != null ? pct(per.pa) : pct(per.change / per.start)) : ''}</td></tr>`; }).join('')}</tbody></table>` : '';
    } else {
      const g = potGrowth(l, id);
      const now = valueOf(l, id, today);
      const o = g.overall;
      figures = `<div class="stat-row"><div><span>Value now</span><b>${fmt(now, cur)}</b><small class="small">${last ? `valuation ${fmtDate(last.date)}${now !== last.value ? ' + payments since' : ''}` : 'no valuation yet'}</small></div>
        ${o ? `<div><span>Growth</span><b class="${o.gain < 0 ? 'neg' : 'pos'}">${o.pa != null ? pa(o.pa) : pct(o.pct)}</b><small class="small">${fmt(o.gain, cur)} over ${yrs(o.from, o.to)}</small></div>` : ''}</div>
        ${o ? `<p class="small">From ${fmt(o.start, cur)} on ${fmtDate(o.from)} to ${fmt(o.end, cur)} on ${fmtDate(o.to)}, with ${fmt(o.paid, cur)} ${o.paid < 0 ? 'taken out' : 'paid in'} along the way${a.ras && o.paid ? ' (including basic-rate tax relief)' : ''}. Growth is worked out after allowing for when the money went in, like a savings rate.</p>` : ''}`;
      table = st.length ? `<table class="tbl pen-tbl"><thead><tr><th>Date</th><th>Value</th><th>Paid in</th><th>Growth</th><th>A year</th></tr></thead><tbody>
        ${[...st].reverse().map((v) => { const per = g.periods.find((x) => x.to === v.date);
          return `<tr data-act="penVal" data-id="${v.id}"><td>${sd(v.date)}</td><td>${v.value != null ? whole(v.value, cur) : '—'}</td><td>${per ? whole(per.paid, cur) : ''}</td><td>${per ? `<span class="${per.gain < 0 ? 'neg' : 'pos'}">${whole(per.gain, cur)}</span>` : ''}</td><td>${per ? (per.pa != null ? pct(per.pa) : pct(per.pct) + '<small>*</small>') : '<small>start</small>'}</td></tr>`; }).join('')}</tbody></table>` : '';
    }
    const chart = series.length > 1 ? `<div class="legend"><span><i style="background:var(--series-in)"></i>${db ? 'Pension a year' : 'Value'}</span>${db ? '' : '<span><i style="background:var(--series-out)"></i>Starting value + paid in</span>'}</div>
      ${api.chart((h) => multiLine(h, series.map((x) => monthLabel(x.month, series.length > 13).replace(/ 20(\d\d)/, ' ’$1')),
        db ? [{ name: 'Pension a year', color: 'var(--series-in)', values: series.map((x) => x.value) }]
          : [{ name: 'Value', color: 'var(--series-in)', values: series.map((x) => x.value) }, { name: 'Starting value + paid in', color: 'var(--series-out)', values: series.map((x) => x.paid) }],
        { tips: series.map((x) => fmtDate(x.date)) }))}
      <p class="foot">Between ${db ? 'statements' : 'valuations'} the line is drawn straight. Add one each year to keep the picture accurate.</p>` : st.length === 1 ? `<p class="small">Add another ${db ? 'statement' : 'valuation'} from a later date to see a growth graph and a yearly growth rate.</p>` : '';

    const reminders = [];
    if (!last) reminders.push(`Add a ${db ? 'statement' : 'valuation'} from your latest statement.`);
    else if ((Date.parse(today) - Date.parse(last.date)) / 86400000 > 400) reminders.push(`The last ${db ? 'statement' : 'valuation'} is from ${fmtDate(last.date)}. Your provider should send one every year; most let you see the value online.`);
    if (!p.wishDate) reminders.push('Record when you last told the provider who should get this pension if you die (an expression of wish or nomination).');
    else if ((Date.parse(today) - Date.parse(p.wishDate)) / 86400000 > 5 * 365) reminders.push(`Your nomination was last updated ${fmtDate(p.wishDate)}. Worth checking it still says what you want.`);
    if (!p.accessDate) reminders.push('Add the date you can take this pension.');
    else if (!db && typeof d === 'string' && age != null && age < 57 && p.accessDate >= '2028-04-06') reminders.push('The minimum pension age rises to 57 on 6 April 2028, so this date may be too early unless the scheme gives you a protected pension age.');

    const det = [
      ['Provider', esc(a.institution || '')], ['Policy or member number', esc(a.accountNumber || '')], ['Employer', esc(p.employer || '')],
      ['Can be taken from', p.accessDate ? `${fmtDate(p.accessDate)}${age != null ? ` (age ${age})` : ''}` : ''],
      ...(db ? [['How it increases', esc(p.indexation || '')], ["Spouse's or partner's pension", p.spouse ? esc(p.spouse) + '%' : '']]
        : [['Tax relief', a.ras ? 'Added by the provider (relief at source)' : 'Paid gross or through salary'], ['Yearly charges', p.charge ? esc(p.charge) + '%' : ''], ['Investments', esc(p.funds || '')]]),
      ['Nomination last updated', p.wishDate ? fmtDate(p.wishDate) : ''], ['Website', p.website ? `<a href="${esc(/^https?:/.test(p.website) ? p.website : 'https://' + p.website)}" target="_blank" rel="noopener">${esc(p.website.replace(/^https?:\/\//, ''))}</a>` : ''],
      ['Phone', p.phone ? `<a href="tel:${esc(p.phone.replace(/\s/g, ''))}">${esc(p.phone)}</a>` : ''], ['Notes', esc(p.notes || '')],
    ].filter(([, v]) => v);

    return `<header><a href="#/pensions" class="back">‹ Pensions</a><button class="link" data-act="penEdit" data-id="${id}">Edit</button></header>
      <h1 class="pad">${esc(a.name)}</h1>
      <p class="pad sub">${[PENSION_KINDS[kindOf(a)], p.status && PENSION_STATUS[p.status], a.closed && 'Closed'].filter(Boolean).map((x) => `<i class="chip">${x}</i>`).join(' ')}</p>
      <section class="card panel">
        <div class="report-head"><h2>${db ? 'Benefits' : 'Value'}</h2><button class="link" data-act="penValNew" data-id="${id}">＋ Add ${db ? 'statement' : 'valuation'}</button></div>
        ${figures}${chart}
        ${table ? `<details class="vals" ${st.length <= 6 ? 'open' : ''}><summary>All ${db ? 'statements' : 'valuations'} (${st.length})</summary><div class="tbl-wrap">${table}</div><p class="foot">Tap a row to change or delete it.${db ? '' : ' * Periods under about six months show the change, not a yearly rate.'}</p></details>` : ''}
      </section>
      ${reminders.length ? `<section class="card"><h2>To do</h2><ul class="todo">${reminders.map((r) => `<li>${r}</li>`).join('')}</ul></section>` : ''}
      ${det.length ? `<section class="card"><h2>Details</h2><dl class="pen-details">${det.map(([k, v]) => `<dt>${k}</dt><dd>${v}</dd>`).join('')}</dl></section>` : ''}
      <ul class="list"><li><a class="row" href="#/acct/${id}"><span>Payments in and out</span><span>›</span></a></li></ul>`;
  };

  // ---------------- add or edit a pension
  const penForm = (a, isNew) => {
    const p = a.pension || { kind: 'dc', status: 'active' };
    const wrap = api.modal(isNew ? 'Add a pension' : 'Pension details', `<form class="form pen-form">
      <div class="seg kind"><label><input type="radio" name="kind" value="dc" ${p.kind !== 'db' ? 'checked' : ''}><span>Pension pot</span></label><label><input type="radio" name="kind" value="db" ${p.kind === 'db' ? 'checked' : ''}><span>Final salary</span></label></div>
      <p class="hint kind-hint"></p>
      <label><span>Name</span><input name="name" required value="${esc(a.name || '')}" placeholder="e.g. Aviva workplace pension"></label>
      <label><span>Provider or scheme</span><input name="institution" value="${esc(a.institution || '')}" placeholder="e.g. Aviva, Royal London, BT Pension Scheme"></label>
      <label><span>Policy or member number</span><input name="accountNumber" value="${esc(a.accountNumber || '')}"></label>
      <label><span>Status</span><select name="status">${Object.entries(PENSION_STATUS).map(([k, v]) => `<option value="${k}" ${p.status === k ? 'selected' : ''}>${v}</option>`).join('')}</select></label>
      <label><span>Employer (for a workplace pension)</span><input name="employer" value="${esc(p.employer || '')}"></label>
      <label><span>Date you can take it</span><input type="date" name="accessDate" value="${esc(p.accessDate || '')}"></label>
      <p class="hint">For a final salary scheme, its normal pension date. For a pot, when you plan to take it, or the earliest date (usually age 57 from April 2028).</p>
      <div class="only-dc">
        <label class="check"><input type="checkbox" name="ras" ${a.ras ? 'checked' : ''}> My payments get basic-rate tax relief added by the provider (relief at source, as with most personal pensions and SIPPs)</label>
        <label><span>Yearly charges %</span><input name="charge" inputmode="decimal" value="${esc(p.charge || '')}" placeholder="e.g. 0.45"></label>
        <label><span>Investments</span><input name="funds" value="${esc(p.funds || '')}" placeholder="e.g. Default lifestyle fund"></label>
      </div>
      <div class="only-db">
        <label><span>How the pension increases</span><input name="indexation" value="${esc(p.indexation || '')}" placeholder="e.g. CPI capped at 5% before and after retirement"></label>
        <label><span>Spouse's or partner's pension %</span><input name="spouse" inputmode="decimal" value="${esc(p.spouse || '')}" placeholder="e.g. 50"></label>
      </div>
      <label><span>Nomination last updated</span><input type="date" name="wishDate" value="${esc(p.wishDate || '')}"></label>
      <p class="hint">When you last told the scheme who should get the pension if you die (expression of wish).</p>
      <label><span>Website</span><input name="website" inputmode="url" value="${esc(p.website || '')}"></label>
      <label><span>Phone</span><input name="phone" inputmode="tel" value="${esc(p.phone || '')}"></label>
      <label><span>Notes</span><textarea name="notes" rows="3">${esc(p.notes || '')}</textarea></label>
      ${isNew ? `<label><span>Latest value or yearly pension (optional)</span><input name="first" inputmode="decimal" placeholder="From your latest statement"></label><label><span>Date of that statement</span><input type="date" name="firstDate" value="${todayISO()}"></label>` : `<label class="check"><input type="checkbox" name="closed" ${a.closed ? 'checked' : ''}> Closed (transferred out or fully taken)</label>`}
      <div class="buttons"><button class="primary">Save</button></div></form>`);
    const form = $('form', wrap);
    const sync = () => {
      const db = form.kind.value === 'db';
      $('.only-dc', form).hidden = db; $('.only-db', form).hidden = !db;
      $('.kind-hint', form).textContent = db ? 'Pays a set yearly income based on your salary and years in the scheme. Record the yearly pension and lump sum from each statement.' : 'A pot of money that you, your employer and tax relief pay into, and that goes up and down with its investments. Record its value from each statement.';
    };
    $$('input[name=kind]', form).forEach((r) => r.addEventListener('change', sync)); sync();
    form.addEventListener('submit', (e) => {
      e.preventDefault();
      const v = (n) => (form[n]?.value || '').trim();
      const kind = form.kind.value;
      const acc = {
        ...a, type: 'pension', name: v('name'), institution: v('institution'), accountNumber: v('accountNumber'), opening: a.opening || 0,
        closed: isNew ? false : form.closed.checked, ras: kind === 'dc' && form.ras.checked,
        pension: { kind, status: v('status'), employer: v('employer'), accessDate: v('accessDate'), wishDate: v('wishDate'), website: v('website'), phone: v('phone'), notes: v('notes'),
          ...(kind === 'dc' ? { charge: v('charge'), funds: v('funds') } : { indexation: v('indexation'), spouse: v('spouse') }) },
      };
      const ops = [{ type: 'upsertAccount', account: acc }];
      const first = isNew ? parseMoney(v('first')) : null;
      if (first) ops.push({ type: 'upsertValuation', valuation: { id: uid('v'), account: acc.id, date: v('firstDate') || todayISO(), ...(kind === 'db' ? { pension: first, value: null } : { value: first }), note: 'Added with the pension' } });
      api.store.apply(...ops);
      api.closeModal();
      if (isNew) location.hash = '#/pension/' + acc.id;
    });
  };
  actions.penNew = () => penForm({ id: uid('a'), type: 'pension', opening: 0 }, true);
  actions.penEdit = (el) => penForm(JSON.parse(JSON.stringify(accountById(L(), el.dataset.id))), false);

  // ---------------- valuations and statements
  const valForm = (v, isNew) => {
    const a = accountById(L(), v.account), db = kindOf(a) === 'db';
    const wrap = api.modal(isNew ? (db ? 'Add statement' : 'Add valuation') : (db ? 'Statement' : 'Valuation'), `<form class="form">
      <label><span>Date</span><input type="date" name="date" required value="${esc(v.date)}"></label>
      ${db ? `<label><span>Pension a year £</span><input name="pension" inputmode="decimal" required value="${pounds(v.pension)}"></label>
        <label><span>Lump sum £ (if the scheme pays one as well)</span><input name="lump" inputmode="decimal" value="${pounds(v.lump)}"></label>
        <label><span>Transfer value £ (optional)</span><input name="value" inputmode="decimal" value="${pounds(v.value)}"></label>
        <p class="hint">Use the same basis each year, for example the pension you've built up so far, so the growth compares like with like. A transfer value counts towards your net worth.</p>`
        : `<label class="big"><span class="cur-sym">£</span><input name="value" inputmode="decimal" required value="${pounds(v.value)}" placeholder="0.00"></label>`}
      <label><span>Note</span><input name="note" value="${esc(v.note || '')}" placeholder="e.g. Annual statement"></label>
      <div class="buttons">${isNew ? '' : '<button type="button" class="danger" data-del>Delete</button>'}<button class="primary">Save</button></div></form>`);
    const form = $('form', wrap);
    $('[data-del]', form)?.addEventListener('click', () => { if (confirm('Delete this ' + (db ? 'statement?' : 'valuation?'))) { api.store.apply({ type: 'deleteValuation', id: v.id }); api.closeModal(); } });
    form.addEventListener('submit', (e) => {
      e.preventDefault();
      const value = parseMoney(form.value.value);
      const rec = { ...v, date: form.date.value, note: form.note.value.trim(), value: value == null ? null : value };
      if (db) { rec.pension = parseMoney(form.pension.value); rec.lump = parseMoney(form.lump.value) || 0; if (!rec.pension) { alert('Enter the pension a year'); return; } }
      else if (value == null) { alert('Enter the value'); return; }
      api.store.apply({ type: 'upsertValuation', valuation: rec });
      api.closeModal();
    });
  };
  actions.penValNew = (el) => valForm({ id: uid('v'), account: el.dataset.id, date: todayISO(), value: null }, true);
  actions.penVal = (el) => valForm({ ...L().valuations.find((v) => v.id === el.dataset.id) }, false);
}
