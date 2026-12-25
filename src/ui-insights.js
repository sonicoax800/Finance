// Screens for the monthly review, subscriptions and what-if sums.
import { fmt, fmtDate, todayISO, accountById, FREQUENCIES, balanceOf } from './ledger.js';
import { monthlyReview, subscriptions, categoryTrends, prevMonth, whatIfLoan, whatIfPurchase, whatIfIsa, netWorthOn, yearReview } from './insights.js';
import { pairedBars, monthLabel } from './charts.js';
import { incomePlan, planSettings } from './retire.js';

export function installInsights(api) {
  const { esc, $, actions, views } = api;
  const L = () => api.L;
  const whole = (p) => fmt(Math.round((p || 0) / 100) * 100).replace(/\.00$/, '');
  const pct = (r) => (r == null || !isFinite(r) ? '' : `${r > 0 ? '+' : r < 0 ? '−' : ''}${Math.abs(r * 100).toFixed(0)}%`);
  const monthName = (k) => new Date(Date.UTC(+k.slice(0, 4), +k.slice(5, 7) - 1, 1)).toLocaleDateString('en-GB', { month: 'long', year: 'numeric', timeZone: 'UTC' });
  const lastMonth = () => prevMonth(todayISO().slice(0, 7));

  // a note on Accounts in the first week of each month
  api.notices.push(() => {
    const today = todayISO(); if (+today.slice(8) > 7) return '';
    const k = lastMonth();
    let seen = null; try { seen = localStorage.getItem('mfs-review-seen'); } catch { /* */ }
    if (seen === k) return '';
    return `<a class="notice" href="#/review/${k}" data-act="reviewSeen" data-k="${k}"><b>Your ${monthName(k).split(' ')[0]} review is ready</b><span>Open</span></a>`;
  });
  actions.reviewSeen = (el) => { try { localStorage.setItem('mfs-review-seen', el.dataset.k); } catch { /* */ } location.hash = '#/review/' + el.dataset.k; };

  // ---------------- monthly review
  views.review = (arg) => {
    const l = L(), today = todayISO();
    const k = /^\d{4}-\d\d$/.test(arg || '') ? arg : lastMonth();
    const r = monthlyReview(l, k, today);
    const delta = (now, then, goodUp) => {
      if (!then) return '';
      const r = (now - then) / then;
      if (Math.abs(r) < 0.005) return `<small>same as ${monthName(prevMonth(k)).split(' ')[0]}</small>`;
      return `<small class="${(r > 0) === !!goodUp ? 'pos' : 'neg'}">${pct(r)} on ${monthName(prevMonth(k)).split(' ')[0]}</small>`;
    };
    const trends = categoryTrends(l, today, planSettings(l).inflation + 1).filter((x) => x.change != null);
    const up = trends.filter((x) => x.aboveInflation).slice(0, 5);
    const short = (m) => monthName(m).split(' ')[0].slice(0, 3);
    const nav = `<nav class="rev-nav"><a href="#/review/${prevMonth(k)}" aria-label="${monthName(prevMonth(k))}">‹ ${short(prevMonth(k))}</a><b>${monthName(k)}</b>${k < today.slice(0, 7) ? `<a href="#/review/${prevMonth(k, -1)}" aria-label="${monthName(prevMonth(k, -1))}">${short(prevMonth(k, -1))} ›</a>` : '<span></span>'}</nav>`;
    return `<header><a href="#/more" class="back">‹ More</a><a class="link" href="#/help/review">Help</a></header>
      <h1 class="pad">Monthly review</h1>
      ${nav}
      <section class="card"><div class="stat-row">
        <div><span>Money in</span><b>${whole(r.cur.in)}</b>${delta(r.cur.in, r.last.in, true)}</div>
        <div><span>Spent</span><b>${whole(r.cur.out)}</b>${delta(r.cur.out, r.last.out)}</div>
        <div><span>${r.saved >= 0 ? 'Saved' : 'Overspent'}</span><b class="${r.saved >= 0 ? 'pos' : 'neg'}">${whole(Math.abs(r.saved))}</b>${r.rate != null ? `<small>${Math.round(r.rate * 100)}% of money in</small>` : ''}</div></div>
        ${r.netWorthChange != null ? `<p class="small">Net worth ${r.netWorthChange >= 0 ? 'up' : 'down'} <b>${whole(Math.abs(r.netWorthChange))}</b> over the month, to ${whole(r.netWorth)}.</p>` : ''}
        ${r.lastYear.out ? `<p class="small">Spending was ${pct((r.cur.out - r.lastYear.out) / r.lastYear.out)} on ${monthName(prevMonth(k, 12))}.</p>` : ''}</section>
      ${r.catRows.length ? `<section class="card"><div class="report-head"><h2>Where it went</h2></div>
        <ul class="kv">${r.catRows.slice(0, 8).map((c) => `<li><span><a href="#/cat/${encodeURIComponent(c.name)}">${esc(c.name)}</a>${c.last ? ` <small class="${c.v > c.last ? 'neg' : 'pos'}">${pct((c.v - c.last) / c.last)}</small>` : ' <small>new</small>'}</span><b>${whole(c.v)}</b></li>`).join('')}</ul></section>` : ''}
      ${r.unusual.length ? `<section class="card"><div class="report-head"><h2>Worth a look</h2></div><ul class="kv">${r.unusual.map((u) => `<li data-act="editTxn" data-id="${u.t.id}"><span>${esc(u.t.payee || '—')}<small> ${fmtDate(u.t.date)} · ${u.usual ? `usually ${whole(u.usual)}` : 'new payee'}</small></span><b>${whole(-u.t.amount)}</b></li>`).join('')}</ul></section>` : ''}
      ${r.rises.length ? `<section class="card"><div class="report-head"><h2>Price rises</h2></div><ul class="kv">${r.rises.map((x) => `<li><span>${esc(x.payee)}<small> ${whole(x.rise.from)} to ${whole(x.rise.to)}</small></span><b class="neg">${pct(x.rise.pct)}</b></li>`).join('')}</ul></section>` : ''}
      <section class="card"><div class="report-head"><h2>Biggest payments</h2></div><ul class="kv">${r.biggest.map((t) => `<li data-act="editTxn" data-id="${t.id}"><span>${esc(t.payee || '—')}<small> ${fmtDate(t.date)}</small></span><b>${whole(-t.amount)}</b></li>`).join('') || '<li>None</li>'}</ul></section>
      ${up.length ? `<section class="card"><div class="report-head"><h2>Rising faster than prices</h2></div><p class="small">The last 12 months against the 12 before.</p>
        <ul class="kv">${up.map((x) => `<li><span>${esc(x.name)}<small> ${whole(x.before)} to ${whole(x.now)} a year</small></span><b class="neg">${pct(x.change)}</b></li>`).join('')}</ul></section>` : ''}`;
  };

  // ---------------- year in review
  api.notices.push(() => {
    const today = todayISO(); if (today.slice(5, 7) !== '01') return '';
    const y = +today.slice(0, 4) - 1;
    let seen = null; try { seen = localStorage.getItem('mfs-year-seen'); } catch { /* */ }
    if (seen === String(y) || !L().transactions.some((t) => t.date.startsWith(String(y)))) return '';
    return `<a class="notice" href="#/year/${y}" data-act="yearSeen" data-y="${y}"><b>Your ${y} in review is ready</b><span>Open</span></a>`;
  });
  actions.yearSeen = (el) => { try { localStorage.setItem('mfs-year-seen', el.dataset.y); } catch { /* */ } location.hash = '#/year/' + el.dataset.y; };
  views.year = (arg) => {
    const l = L(), today = todayISO();
    const y = /^\d{4}$/.test(arg || '') ? +arg : (today.slice(5, 7) === '01' ? +today.slice(0, 4) - 1 : +today.slice(0, 4));
    const r = yearReview(l, y, today);
    const ch = (now, then, goodUp) => { if (!then) return ''; const x = (now - then) / then; if (Math.abs(x) < 0.005) return `<small>same as ${y - 1}</small>`; return `<small class="${(x > 0) === !!goodUp ? 'pos' : 'neg'}">${pct(x)} on ${y - 1}</small>`; };
    const mName = (k) => new Date(Date.UTC(+k.slice(0, 4), +k.slice(5, 7) - 1, 1)).toLocaleDateString('en-GB', { month: 'long', timeZone: 'UTC' });
    return `<header><a href="#/more" class="back">‹ More</a><a class="link" href="#/help/review">Help</a></header>
      <h1 class="pad">${y} in review</h1>
      <nav class="rev-nav"><a href="#/year/${y - 1}">‹ ${y - 1}</a><b>${y}${r.partial ? ' so far' : ''}</b>${y < +today.slice(0, 4) ? `<a href="#/year/${y + 1}">${y + 1} ›</a>` : '<span></span>'}</nav>
      <section class="card wide"><div class="stat-row">
        <div><span>Money in</span><b>${whole(r.cur.in)}</b>${ch(r.cur.in, r.prev.in, true)}</div>
        <div><span>Spent</span><b>${whole(r.cur.out)}</b>${ch(r.cur.out, r.prev.out, false)}</div>
        <div><span>${r.cur.net >= 0 ? 'Saved' : 'Overspent'}</span><b class="${r.cur.net >= 0 ? 'pos' : 'neg'}">${whole(Math.abs(r.cur.net))}</b>${r.rate != null ? `<small>${Math.round(r.rate * 100)}% of money in</small>` : ''}</div></div>
        ${r.netWorthChange != null ? `<p class="small">Net worth ${r.netWorthChange >= 0 ? 'grew' : 'fell'} by <b>${whole(Math.abs(r.netWorthChange))}</b> over the year, to ${whole(r.netWorth)}.</p>` : ''}
        ${r.months.length > 1 ? api.chart((h) => pairedBars(h, r.months.map((m) => ({ label: monthLabel(m.month, false), tip: monthLabel(m.month), a: m.in, b: m.out })), { names: ['In', 'Out'], height: 190 })) : ''}
        ${r.best && r.worst ? `<p class="small">Best month for saving: <b>${mName(r.best.month)}</b> (${whole(r.best.net)}). Most spent: <b>${mName(r.worst.month)}</b> (${whole(r.worst.out)}).</p>` : ''}</section>
      ${r.catRows.length ? `<section class="card"><div class="report-head"><h2>Where it went</h2></div>
        <ul class="kv">${r.catRows.slice(0, 10).map((c) => `<li><span>${esc(c.name)}${c.prev ? ` <small class="${c.v > c.prev ? 'neg' : 'pos'}">${pct((c.v - c.prev) / c.prev)}</small>` : ' <small>new</small>'}</span><b>${whole(c.v)}</b></li>`).join('')}</ul></section>` : ''}
      <section class="card"><div class="report-head"><h2>Biggest payments</h2></div><ul class="kv">${r.big.map((t) => `<li data-act="editTxn" data-id="${t.id}"><span>${esc(t.payee || '—')}<small> ${fmtDate(t.date)}</small></span><b>${whole(-t.amount)}</b></li>`).join('') || '<li>None</li>'}</ul>
        ${r.subsCount ? `<p class="small">Regular payments now cost <b>${whole(r.subsYearly)}</b> a year across ${r.subsCount}. <a href="#/subscriptions">See them</a></p>` : ''}</section>
      <p class="foot pad">Calendar year. Transfers between your own accounts and pension accounts aren't counted. For tax years, see Reports › Tax.</p>`;
  };

  // ---------------- subscriptions
  views.subscriptions = () => {
    const l = L(), today = todayISO();
    const subs = subscriptions(l, today);
    const total = subs.reduce((s, x) => s + x.yearly, 0);
    return `<header><a href="#/more" class="back">‹ More</a><a class="link" href="#/help/review">Help</a></header>
      <h1 class="pad">Regular payments</h1>
      <section class="hero slim-hero"><div class="hero-label">A year, in total</div><div class="hero-value">${whole(total)}</div><div class="hero-sub">${subs.length} regular payment${subs.length === 1 ? '' : 's'} found in your history${subs.filter((x) => x.rise).length ? ` · ${subs.filter((x) => x.rise).length} went up last time` : ''}</div></section>
      ${subs.length ? `<ul class="list accts">${subs.map((x) => `<li><a class="row acct" href="#" data-act="subOpen" data-p="${esc(x.payee)}"><span class="p"><b>${esc(x.payee)}${x.rise ? ` <i class="chip warn">up ${pct(x.rise.pct)}</i>` : ''}</b>
        <small>${whole(x.amount)} ${FREQUENCIES[x.freq].toLowerCase()} · next about ${fmtDate(x.next)}</small>
        <small>${esc(accountById(l, x.account)?.name || '')}${x.scheduled ? '' : ' · not scheduled'}${x.yearRise ? ` · ${pct(x.yearRise)} on a year ago` : ''}</small></span>
        <span class="amt">${whole(x.yearly)}<small class="per">a year</small></span></a></li>`).join('')}</ul>` : api.emptyState('No regular payments found yet. They appear once a payee has been paid about the same amount three times at a regular interval.')}
      <p class="foot pad">Found from payments to the same payee at regular intervals with similar amounts. Bills that change a lot, like energy, may not show. Renewals for yearly ones are estimated from the last payment.</p>`;
  };
  actions.subOpen = (el) => { api.saveSearch({ preset: 'any', kind: 'all', text: el.dataset.p }); location.hash = '#/search'; };

  // ---------------- what if
  const wf = () => { try { return JSON.parse(sessionStorage.getItem('whatif') || '{}'); } catch { return {}; } };
  const setWf = (patch) => { sessionStorage.setItem('whatif', JSON.stringify({ ...wf(), ...patch })); api.render(); };
  actions.wfSet = (el) => setWf({ [el.dataset.f]: el.value });
  views.whatif = () => {
    const l = L(), today = todayISO(), w = wf(), plan = planSettings(l);
    const n = (k, d) => { const v = parseFloat(w[k]); return isFinite(v) ? v : d; };
    const inp = (k, label, d, unit = '') => `<label><span>${label}</span><span class="wf-in">${unit === '£' ? '£' : ''}<input inputmode="decimal" data-on="change" data-act="wfSet" data-f="${k}" value="${esc(w[k] ?? d)}">${unit && unit !== '£' ? unit : ''}</span></label>`;
    // loan
    const loans = l.accounts.filter((a) => a.type === 'loan' && !a.closed && a.loan?.rate);
    const loanA = loans.find((a) => a.id === w.loan) || loans[0];
    let loanCard = '<p class="small">Add a loan or mortgage with its rate and payment (open the account, then Loan details) to try overpaying.</p>';
    if (loanA) {
      const owed = Math.abs(balanceOf(l, loanA.id, today));
      const r = whatIfLoan(owed, loanA.loan.rate, loanA.loan.payment, today.slice(0, 8) + '01', { extra: Math.round(n('extra', 100) * 100), lump: Math.round(n('lump', 0) * 100) });
      loanCard = `${loans.length > 1 ? `<label><span>Loan</span><select data-on="change" data-act="wfSet" data-f="loan">${loans.map((a) => `<option value="${a.id}" ${a.id === loanA.id ? 'selected' : ''}>${esc(a.name)}</option>`).join('')}</select></label>` : `<p class="small">${esc(loanA.name)}: ${whole(owed)} at ${loanA.loan.rate}%.</p>`}
        <div class="wf-grid">${inp('extra', 'Extra each month', 100, '£')}${inp('lump', 'One-off payment now', 0, '£')}</div>
        ${r.savedInterest != null ? `<p>Paid off <b>${r.monthsSooner} months sooner</b> (${fmtDate(r.alt.payoff)} instead of ${fmtDate(r.base.payoff)}), saving <b>${whole(r.savedInterest)}</b> in interest.</p>` : '<p class="small">The payment doesn\'t cover the interest.</p>'}
        <p class="foot">Check your lender's early repayment charges; many allow 10% a year without charge.</p>`;
    }
    // retire earlier or later
    const dob = l.settings?.dob;
    let retCard = '<p class="small">Add your date of birth in Pensions to try this.</p>';
    if (dob) {
      const shift = n('retShift', -2), age = plan.retireAge + shift;
      const o = { allAtRetire: true };
      const base = incomePlan(l, today, dob, { ...o }), alt = incomePlan(l, today, dob, { ...o, retireAge: age });
      const at = (P, a) => P.rows.find((r) => r.age === a) || P.rows[0];
      const later = Math.max(age, plan.retireAge, 68);
      const ageBase = Math.max(plan.retireAge, 68);
      retCard = `<div class="wf-grid">${inp('retShift', 'Years earlier (−) or later (+)', -2)}</div>
        <p>Taking all your pensions at <b>${age}</b> instead of ${plan.retireAge}:</p>
        <ul class="kv"><li><span>Pots when you start</span><b>${whole(alt.potAtRetire)} <small>not ${whole(base.potAtRetire)}</small></b></li>
        <li><span>Income in the first year</span><b>${whole(at(alt, age)?.gross)} <small>not ${whole(at(base, plan.retireAge)?.gross)}</small></b></li>
        <li><span>Once the State Pension starts</span><b>${whole(at(alt, later)?.gross)} <small>not ${whole(at(base, ageBase)?.gross)}</small></b></li></ul>
        <p class="foot">A year, in today's money, before tax. Pots and final salary schemes all start at the new age here (final salary using its early or late factors); your own plan in Pensions keeps each one's date. The State Pension still starts at State Pension age.</p>`;
    }
    // big purchase
    const cost = Math.round(n('cost', 20000) * 100), yrs = n('years', 10);
    const pu = whatIfPurchase(cost, plan.growth, plan.inflation, yrs);
    const nwNow = netWorthOn(l, today);
    const puCard = `<div class="wf-grid">${inp('cost', 'Cost', 20000, '£')}${inp('years', 'Over years', 10)}</div>
      <p>Net worth would fall from ${whole(nwNow)} to <b>${whole(nwNow - cost)}</b>. Left invested at ${plan.growth}% growth instead, the money might be worth <b>${whole(pu.wouldBe)}</b> in today's money after ${yrs} years.</p>`;
    // ISA
    const amt = Math.round(n('isaAmt', 20000) * 100), rate = n('isaRate', 4.5), tax = n('isaTax', 40);
    const isa = whatIfIsa(amt, rate, tax, 2000000);
    const isaCard = `<div class="wf-grid">${inp('isaAmt', 'Move into an ISA', 20000, '£')}${inp('isaRate', 'Interest rate', 4.5, '%')}${inp('isaTax', 'Your tax on savings', 40, '%')}</div>
      <p>${isa.moved < amt ? `Up to the ${whole(2000000)} yearly ISA allowance: ` : ''}${whole(isa.moved)} earning ${rate}% is ${whole(isa.interest)} interest a year; in an ISA that's tax-free, saving about <b>${whole(isa.taxSaved)}</b> a year in tax.</p>
      <p class="foot">Basic-rate taxpayers have a £1,000 personal savings allowance (higher rate £500), so smaller amounts may already be tax-free.</p>`;
    return `<header><a href="#/more" class="back">‹ More</a><a class="link" href="#/help/review">Help</a></header>
      <h1 class="pad">What if…</h1>
      <section class="card"><div class="report-head"><h2>I overpay my mortgage or loan</h2></div>${loanCard}</section>
      <section class="card"><div class="report-head"><h2>I retire earlier or later</h2></div>${retCard}</section>
      <section class="card"><div class="report-head"><h2>I make a big purchase</h2></div>${puCard}</section>
      <section class="card"><div class="report-head"><h2>I move savings into an ISA</h2></div>${isaCard}</section>
      <p class="foot pad">Rough sums to help you think it through, not advice.</p>`;
  };
}
