// Loans and mortgages: details, amortisation, overpayments and monthly payment set-up.
import { uid, fmt, fmtDate, todayISO, parseMoney, accountById, balanceOf, addFrequency, currencyOf } from './ledger.js';
import { amortise, loanPayment } from './plan.js';

export function installLoans(api) {
  const { esc, $, actions } = api;
  const L = () => api.L;
  const nextDay = (day, today) => {
    const [y, m] = today.split('-').map(Number);
    const mk = (yy, mm) => { const last = new Date(Date.UTC(yy, mm, 0)).getUTCDate(); return `${yy}-${String(mm).padStart(2, '0')}-${String(Math.min(day, last)).padStart(2, '0')}`; };
    const d = mk(y, m);
    return d > today ? d : (m === 12 ? mk(y + 1, 1) : mk(y, m + 1));
  };

  api.accountPanels.push((a) => {
    if (a.type !== 'loan') return '';
    const l = L(), today = todayISO(), cur = currencyOf(l, a.id);
    const lo = a.loan;
    if (!lo?.rate) return `<section class="card panel"><h2>Loan details</h2><p class="small">Add the interest rate and monthly payment to see how much interest you'll pay, when it will be paid off, and what overpaying would save. The app can then enter each month's interest and payment for you.</p>
      <button class="primary" data-act="loanEdit" data-id="${a.id}">Add loan details</button></section>`;
    const owed = Math.abs(balanceOf(l, a.id, today));
    const day = lo.day || 1;
    const first = nextDay(day, today);
    const plan = amortise(owed, lo.rate, lo.payment, first);
    const extra = parseMoney(sessionStorage.getItem('loanExtra:' + a.id) || '') || 0;
    const over = extra ? amortise(owed, lo.rate, lo.payment, first, extra) : null;
    const nx = plan.rows[0];
    const hasSched = l.schedules.some((s) => !s.done && s.next && (s.template.to === a.id || (s.template.account === a.id && s.template.calc === 'loanInterest')));
    const years = new Map();
    for (const r of plan.rows) { const y = r.date.slice(0, 4); const x = years.get(y) || { y, paid: 0, interest: 0, end: 0 }; x.paid += r.payment; x.interest += r.interest; x.end = r.balance; years.set(y, x); }
    return `<section class="card panel loan"><div class="report-head"><h2>Loan</h2><button class="link" data-act="loanEdit" data-id="${a.id}">Change details</button></div>
      <div class="stat-row"><div><span>Owed now</span><b>${fmt(owed, cur)}</b></div><div><span>Rate</span><b>${lo.rate}%</b></div><div><span>Monthly payment</span><b>${fmt(lo.payment, cur)}</b></div></div>
      ${plan.never ? `<p class="notice-inline">The monthly payment doesn't cover the interest (${fmt(Math.round(owed * lo.rate / 1200), cur)} a month), so the loan would never be paid off.</p>` : `
      <div class="stat-row"><div><span>Paid off</span><b>${fmtDate(plan.payoff)}</b><small class="small">${Math.floor(plan.months / 12)} years ${plan.months % 12} months</small></div><div><span>Interest still to pay</span><b>${fmt(plan.totalInterest, cur)}</b></div></div>
      ${nx ? `<p class="small">Next payment on ${fmtDate(nx.date)}: ${fmt(nx.interest, cur)} interest and ${fmt(nx.principal, cur)} off the balance.</p>` : ''}
      <div class="overpay"><label><span>Overpay each month</span><span class="rate-in">£<input inputmode="decimal" data-on="change" data-act="loanExtra" data-id="${a.id}" value="${extra ? (extra / 100).toFixed(0) : ''}" placeholder="0"></span></label>
        ${over && !over.never ? `<p class="ok">Paid off ${fmtDate(over.payoff)}, ${plan.months - over.months} months sooner, saving ${fmt(plan.totalInterest - over.totalInterest, cur)} in interest.</p>` : ''}</div>
      <details><summary>Year by year</summary><table class="tbl"><thead><tr><th>Year</th><th>Paid</th><th>Interest</th><th>Owed at end</th></tr></thead><tbody>
        ${[...years.values()].map((x) => `<tr><td>${x.y}</td><td>${fmt(x.paid, cur)}</td><td>${fmt(x.interest, cur)}</td><td>${fmt(x.end, cur)}</td></tr>`).join('')}</tbody></table></details>`}
      ${hasSched ? '<p class="foot">Monthly interest and payments are set up in Scheduled.</p>' : `<button data-act="loanSetup" data-id="${a.id}">Set up monthly interest and payments</button>`}
      <p class="foot">Assumes the rate stays the same and interest is worked out monthly on the balance. Lenders' own figures may differ slightly; check early repayment charges before overpaying.</p>
    </section>`;
  });
  actions.loanExtra = (el) => { sessionStorage.setItem('loanExtra:' + el.dataset.id, el.value); api.render(); };

  actions.loanEdit = (el) => {
    const a = { ...accountById(L(), el.dataset.id) };
    const lo = a.loan || {};
    const owed = Math.abs(balanceOf(L(), a.id, todayISO()));
    const wrap = api.modal('Loan details', `<form class="form">
      <label><span>Interest rate (% a year)</span><input name="rate" inputmode="decimal" required value="${lo.rate ?? ''}" placeholder="e.g. 4.29"></label>
      <label><span>Monthly payment £</span><input name="payment" inputmode="decimal" value="${lo.payment ? (lo.payment / 100).toFixed(2) : ''}"></label>
      <label><span>Or: months left to pay (works out the payment)</span><input name="months" inputmode="numeric" value=""></label>
      <label><span>Payment day of the month</span><input name="day" inputmode="numeric" value="${lo.day || 1}"></label>
      <p class="hint">The balance owed (${fmt(owed)}) comes from the account's register. Record the loan as money owed, with a minus sign on the opening balance.</p>
      <div class="buttons"><button class="primary">Save</button></div></form>`);
    const form = $('form', wrap);
    form.addEventListener('submit', (e) => {
      e.preventDefault();
      const rate = parseFloat(form.rate.value);
      let payment = parseMoney(form.payment.value);
      const months = parseInt(form.months.value, 10);
      if (!(rate >= 0)) { alert('Enter the interest rate'); return; }
      if (months > 0) payment = loanPayment(owed, rate, months);
      if (!payment) { alert('Enter the monthly payment, or the number of months left'); return; }
      api.store.apply({ type: 'upsertAccount', account: { ...a, loan: { ...lo, rate, payment: Math.abs(payment), day: Math.min(31, Math.max(1, parseInt(form.day.value, 10) || 1)) } } });
      api.closeModal();
    });
  };

  actions.loanSetup = (el) => {
    const l = L(), a = accountById(l, el.dataset.id), today = todayISO();
    const first = nextDay(a.loan.day || 1, today);
    const wrap = api.modal('Monthly interest and payments', `<form class="form">
      <p class="small">Each month the app will add the interest to ${esc(a.name)} (worked out from the balance at ${a.loan.rate}%), then record your payment as a transfer into it, so the balance comes down by the right amount.</p>
      <label><span>Pay from</span><select name="from">${api.accountOptions(l.accounts.find((x) => x.type === 'current' && !x.closed)?.id, a.id)}</select></label>
      <label><span>First payment</span><input type="date" name="first" value="${first}"></label>
      <label><span>Payment £</span><input name="pay" inputmode="decimal" value="${(a.loan.payment / 100).toFixed(2)}"></label>
      <label class="check"><input type="checkbox" name="auto" checked> Enter them automatically each month</label>
      <div class="buttons"><button class="primary">Set up</button></div></form>`);
    const form = $('form', wrap);
    form.addEventListener('submit', (e) => {
      e.preventDefault();
      const pay = Math.abs(parseMoney(form.pay.value) || a.loan.payment);
      const day = +form.first.value.slice(8, 10);
      let cat = l.categories.find((c) => /mortgage interest|loan interest/i.test(c.name));
      const ops = [];
      if (!cat) { cat = { id: uid('c'), name: a.type === 'loan' && /mortgage/i.test(a.name) ? 'Mortgage interest' : 'Loan interest' }; ops.push({ type: 'upsertCategory', category: cat }); }
      ops.push({ type: 'upsertSchedule', schedule: { id: uid('s'), template: { account: a.id, amount: 0, calc: 'loanInterest', payee: 'Interest', category: cat.id, memo: `${a.loan.rate}% a year`, to: null }, freq: 'monthly', anchor: day, next: form.first.value, end: null, auto: form.auto.checked } });
      ops.push({ type: 'upsertSchedule', schedule: { id: uid('s'), template: { account: form.from.value, amount: -pay, payee: `${a.name} payment`, category: null, memo: '', to: a.id }, freq: 'monthly', anchor: day, next: form.first.value, end: null, auto: form.auto.checked } });
      api.store.apply(...ops);
      api.closeModal(); api.toast('Set up');
    });
  };
}
