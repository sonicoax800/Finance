import { emptyLedger, applyOp, todayISO, addFrequency } from './ledger.js';

// Made-up sample data for trying the app. Never saved anywhere.
export function demoLedger() {
  const L = emptyLedger();
  const acct = (a) => applyOp(L, { type: 'upsertAccount', account: { closed: false, ...a } });
  const plus = (days) => { const d = new Date(); d.setDate(d.getDate() + days); return todayISO(d); };
  acct({ id: 'cur', name: 'Everyday current', type: 'current', opening: 180000, institution: 'Nationwide', accountNumber: '31926819', sortCode: '07-04-36' });
  acct({ id: 'sav', name: 'Easy access saver', type: 'savings', opening: 900000, institution: 'Chase', accountNumber: '50112233', rate: '4.1% AER' });
  acct({ id: 'fix', name: '1 year fixed ISA', type: 'isa', opening: 1500000, institution: 'Coventry Building Society', accountNumber: '77812345', rate: '4.45% AER', maturity: plus(38) });
  acct({ id: 'ss', name: 'Stocks & Shares ISA', type: 'isa', opening: 2400000, institution: 'Vanguard' });
  acct({ id: 'gia', name: 'General investment', type: 'investment', opening: 800000, institution: 'Hargreaves Lansdown', reference: 'HL-448812' });
  acct({ id: 'eur', name: 'Euro account', type: 'current', opening: 250000, institution: 'Wise', currency: 'EUR' });
  acct({ id: 'cc', name: 'Credit card', type: 'credit', opening: -42000, institution: 'American Express', accountNumber: '3782822463100051' });
  applyOp(L, { type: 'setSettings', settings: { rates: { EUR: 0.84 }, ratesDate: todayISO() } });
  const cats = ['Groceries', 'Bills: Energy', 'Bills: Council tax', 'Bills: Broadband', 'Eating out', 'Fuel', 'Holidays', 'Home', 'Salary', 'Interest', 'Dividends'];
  cats.forEach((name, i) => applyOp(L, { type: 'upsertCategory', category: { id: 'c' + i, name } }));
  let n = 0, seed = 7;
  const rnd = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
  const t = (date, account, amount, payee, category = null, to = null) =>
    applyOp(L, { type: 'upsertTxn', txn: { id: 'd' + n++, date, account, amount: Math.round(amount), payee, category, to, memo: '', cleared: true } });
  const now = new Date();
  for (let m = 26; m >= 0; m--) {
    const base = new Date(now.getFullYear(), now.getMonth() - m, 1);
    const day = (d) => { const x = new Date(base); x.setDate(d); return todayISO(x); };
    if (day(1) > todayISO()) break;
    const before = (d) => day(d) <= todayISO();
    if (before(25)) t(day(25), 'cur', 342000 + (m % 12 === 3 ? 150000 : 0), 'Employer Ltd', 'c8');
    if (before(26)) t(day(26), 'cur', -60000, 'Monthly saving', null, 'sav');
    if (before(27)) t(day(27), 'cur', -50000, 'ISA top-up', null, 'ss');
    if (before(1)) t(day(1), 'cur', -(9000 + rnd() * 9000 * (base.getMonth() < 3 || base.getMonth() > 9 ? 1.6 : 1)), 'Octopus Energy', 'c1');
    if (before(1) && base.getMonth() !== 1 && base.getMonth() !== 2) t(day(1), 'cur', -21400, 'Council tax', 'c2');
    if (before(3)) t(day(3), 'cur', -3500, 'BT Broadband', 'c3');
    for (const d of [4, 11, 18, 24]) if (before(d)) t(day(d), 'cc', -(5500 + rnd() * 6000), rnd() > 0.5 ? 'Tesco' : 'Sainsbury’s', 'c0');
    for (const d of [8, 21]) if (before(d)) t(day(d), 'cc', -(2500 + rnd() * 5000), rnd() > 0.5 ? 'Dishoom' : 'Pizza Express', 'c4');
    if (before(14)) t(day(14), 'cc', -(5500 + rnd() * 2000), 'Shell', 'c5');
    if (before(16) && rnd() > 0.6) t(day(16), 'cc', -(8000 + rnd() * 30000), 'John Lewis', 'c7');
    if (before(15) && m % 6 === 2) t(day(15), 'cc', -(90000 + rnd() * 60000), 'British Airways', 'c6');
    if (before(20)) t(day(20), 'cur', -1, 'Amex payment', null, 'cc');
    if (before(28)) t(day(28), 'sav', 3000 + (26 - m) * 120, 'Interest', 'c9');
    if (before(28) && m % 3 === 0) t(day(28), 'gia', 18000 + rnd() * 6000, 'Dividend', 'c10');
    if (before(28) && m % 6 === 0) t(day(28), 'ss', 26000 + rnd() * 8000, 'Dividend', 'c10');
  }
  t(plus(-40), 'cur', -100000, 'To Wise', null, 'eur'); L.transactions[L.transactions.length - 1].toAmount = 118500;
  t(plus(-20), 'eur', -4520, 'Café de Flore', 'c4');
  // card payments clear the previous month's spending
  let cc = -42000;
  for (const tx of [...L.transactions].sort((a, b) => a.date.localeCompare(b.date))) {
    if (tx.payee === 'Amex payment') { tx.amount = cc; cc = 0; } else if (tx.account === 'cc') cc += tx.amount;
  }
  const d36 = plus(-35);
  applyOp(L, { type: 'upsertSchedule', schedule: { id: 's1', template: { account: 'cur', amount: -14500, payee: 'Octopus Energy', category: 'c1', memo: '', to: null }, freq: 'monthly', anchor: +d36.slice(8, 10), next: addFrequency(d36, 'monthly', +d36.slice(8, 10)), end: null, auto: false } });
  return L;
}
