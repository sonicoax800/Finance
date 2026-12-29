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
  acct({ id: 'mtg', name: 'Mortgage', type: 'loan', opening: -18500000, institution: 'Nationwide', loan: { rate: 4.29, payment: 105000, day: 1 } });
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
  // a few things for the Check-up to find
  t(plus(-12), 'cur', -25000, 'Transfer to savings'); t(plus(-11), 'sav', 25000, 'From current account');
  t(plus(-9), 'cc', -4210, 'Tesco', 'c0'); t(plus(-9), 'cc', -4210, 'Tesco', 'c0');
  t(plus(-6), 'cur', -1899, 'Amazon'); t(plus(-30), 'cur', -2450, 'Amazon');
  // card payments clear the previous month's spending
  let cc = -42000;
  for (const tx of [...L.transactions].sort((a, b) => a.date.localeCompare(b.date))) {
    if (tx.payee === 'Amex payment') { tx.amount = cc; cc = 0; } else if (tx.account === 'cc') cc += tx.amount;
  }
  // Pension with valuations, investments with holdings
  acct({ id: 'sipp', name: 'SIPP', type: 'pension', opening: 0, institution: 'AJ Bell', accountNumber: 'AB1234567', ras: true,
    pension: { kind: 'dc', status: 'active', accessDate: '2032-06-01', charge: '0.25', funds: 'Global tracker', wishDate: '2019-03-01', website: 'ajbell.co.uk' } });
  acct({ id: 'wp', name: 'Workplace pension', type: 'pension', opening: 0, institution: 'Aviva', pension: { kind: 'dc', status: 'deferred', employer: 'Former employer', accessDate: '2032-06-01', charge: '0.4' } });
  acct({ id: 'fs', name: 'Engineering pension scheme', type: 'pension', opening: 0, institution: 'Northgate trustees',
    pension: { kind: 'db', status: 'deferred', accessDate: '2034-06-01', indexation: 'CPI, capped at 5%', spouse: '50', wishDate: '2024-01-15' } });
  acct({ id: 'home', name: 'Home', type: 'property', opening: 0 });
  applyOp(L, { type: 'upsertSecurity', security: { id: 'vwrl', name: 'Vanguard FTSE All-World ETF', ticker: 'VWRL.LON', kind: 'etf' } });
  applyOp(L, { type: 'upsertSecurity', security: { id: 'lsi', name: 'Legal & General UK Index', isin: 'GB00BG0QPL53', kind: 'fund' } });
  applyOp(L, { type: 'upsertSecurity', security: { id: 'ulvr', name: 'Unilever', ticker: 'ULVR.LON', kind: 'share', pence: true } });
  const inv = (date, account, action, security, units, price, extra = {}) => {
    const amount = action === 'buy' ? -Math.round(units * price * 100) - (extra.fees || 0) : action === 'sell' ? Math.round(units * price * 100) - (extra.fees || 0) : extra.amount || 0;
    applyOp(L, { type: 'upsertTxn', txn: { id: 'i' + n++, date, account, amount, payee: { vwrl: 'Vanguard FTSE All-World ETF', lsi: 'Legal & General UK Index', ulvr: 'Unilever' }[security], category: extra.category || null, cleared: true, inv: { action, security, units, price, fees: extra.fees || 0, ...(extra.inv || {}) } } });
  };
  inv(plus(-700), 'gia', 'buy', 'vwrl', 60, 95, { fees: 995 });
  inv(plus(-500), 'gia', 'buy', 'ulvr', 120, 41.2, { fees: 995 });
  inv(plus(-400), 'ss', 'buy', 'lsi', 4000, 2.45);
  inv(plus(-200), 'gia', 'sell', 'ulvr', 50, 46.8, { fees: 995 });
  inv(plus(-150), 'gia', 'div', 'ulvr', 0, 0, { amount: 2860, category: 'c10' });
  inv(plus(-60), 'ss', 'reinvest', 'lsi', 52, 2.71, { category: 'c10', inv: { income: Math.round(52 * 2.71 * 100) } });
  applyOp(L, { type: 'setPrices', prices: [
    { security: 'vwrl', date: plus(-3), price: 118.4 }, { security: 'ulvr', date: plus(-3), price: 47.95 }, { security: 'lsi', date: plus(-50), price: 2.83 },
    { security: 'vwrl', date: plus(-200), price: 104.1 }, { security: 'vwrl', date: plus(-400), price: 99.7 },
  ] });
  t(plus(-700), 'cur', -800000, 'To HL', null, 'gia');
  for (const [d, v] of [[-720, 14200000], [-540, 15100000], [-360, 16050000], [-180, 17400000], [-20, 18630000]]) applyOp(L, { type: 'upsertValuation', valuation: { id: 'v' + d, account: 'sipp', date: plus(d), value: v } });
  for (let m = 0; m < 24; m += 1) t(plus(-30 * m - 5), 'cur', -40000, 'SIPP contribution', null, 'sipp');
  for (const [d, v] of [[-1460, 3850000], [-1095, 4120000], [-730, 3960000], [-365, 4410000], [-40, 4780000]]) applyOp(L, { type: 'upsertValuation', valuation: { id: 'w' + d, account: 'wp', date: plus(d), value: v } });
  for (const [d, p, l, c] of [[-1095, 1120000, 3360000, 26100000], [-730, 1175000, 3525000, 27400000], [-365, 1240000, 3720000, 29500000], [-30, 1290000, 3870000, 31200000]]) applyOp(L, { type: 'upsertValuation', valuation: { id: 'f' + d, account: 'fs', date: plus(d), pension: p, lump: l, value: c, atAge: 65 } });
  applyOp(L, { type: 'upsertValuation', valuation: { id: 'f60', account: 'fs', date: plus(-30), pension: 1010000, lump: 3030000, value: null, atAge: 60 } });
  applyOp(L, { type: 'setSettings', settings: { dob: '1970-05-12', penTarget: { guided: true } } });
  acct({ id: 'sp', name: 'State Pension', type: 'pension', opening: 0, excludeNW: true, pension: { kind: 'state' } });
  applyOp(L, { type: 'upsertValuation', valuation: { id: 'spv1', account: 'sp', date: plus(-200), pension: Math.round(221.2 * 52.18 * 100), value: null, niYears: 31 } });
  applyOp(L, { type: 'upsertValuation', valuation: { id: 'vh1', account: 'home', date: plus(-600), value: 42500000 } });
  applyOp(L, { type: 'upsertValuation', valuation: { id: 'vh2', account: 'home', date: plus(-30), value: 44000000 } });
  // Budgets, a goal, rules
  applyOp(L, { type: 'upsertBudget', budget: { id: 'b1', target: 'group:Groceries', amount: 25000 } });
  applyOp(L, { type: 'upsertBudget', budget: { id: 'b2', target: 'group:Eating out', amount: 6000 } });
  applyOp(L, { type: 'upsertBudget', budget: { id: 'b3', target: 'group:Bills', amount: 45000 } });
  applyOp(L, { type: 'upsertGoal', goal: { id: 'g1', name: 'New car', target: 2000000, date: plus(400), accounts: ['sav'] } });
  applyOp(L, { type: 'upsertRule', rule: { id: 'r1', text: 'tesco', category: 'c0', rename: 'Tesco' } });
  applyOp(L, { type: 'setSettings', settings: { income: { [new Date().getMonth() >= 3 ? new Date().getFullYear() : new Date().getFullYear() - 1]: 5400000 } } });
  const d36 = plus(-35);
  applyOp(L, { type: 'upsertSchedule', schedule: { id: 's2', template: { account: 'cur', amount: -21400, payee: 'Council tax', category: 'c2', memo: '', to: null }, freq: 'monthly', anchor: 1, next: plus(6).slice(0, 8) + '01' > plus(0) ? plus(6).slice(0, 8) + '01' : addFrequency(plus(0).slice(0, 8) + '01', 'monthly', 1), end: null, auto: true } });
  applyOp(L, { type: 'upsertSchedule', schedule: { id: 's3', template: { account: 'cur', amount: 342000, payee: 'Employer Ltd', category: 'c8', memo: '', to: null }, freq: 'monthly', anchor: 25, next: addFrequency(plus(-10).slice(0, 8) + '25', 'monthly', 25), end: null, auto: false } });
  applyOp(L, { type: 'upsertSchedule', schedule: { id: 's1', template: { account: 'cur', amount: -14500, payee: 'Octopus Energy', category: 'c1', memo: '', to: null }, freq: 'monthly', anchor: +d36.slice(8, 10), next: addFrequency(d36, 'monthly', +d36.slice(8, 10)), end: null, auto: false } });
  return L;
}
