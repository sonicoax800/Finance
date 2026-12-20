import { emptyLedger, applyOp, todayISO, addFrequency } from './ledger.js';

// Made-up sample data for trying the app. Never saved anywhere.
export function demoLedger() {
  const L = emptyLedger();
  const a = (id, name, type, opening) => applyOp(L, { type: 'upsertAccount', account: { id, name, type, opening, closed: false } });
  a('cur', 'Current account', 'current', 120000);
  a('sav', 'Easy access saver', 'savings', 500000);
  a('isa', 'Stocks & Shares ISA', 'isa', 1500000);
  a('cc', 'Credit card', 'credit', -23000);
  const cats = ['Groceries', 'Bills: Energy', 'Bills: Council tax', 'Eating out', 'Fuel', 'Salary', 'Interest'];
  cats.forEach((name, i) => applyOp(L, { type: 'upsertCategory', category: { id: 'c' + i, name } }));
  const day = (n) => { const d = new Date(); d.setDate(d.getDate() - n); return todayISO(d); };
  let n = 0;
  const t = (date, account, amount, payee, category = null, to = null) =>
    applyOp(L, { type: 'upsertTxn', txn: { id: 'd' + n++, date, account, amount, payee, category, to, memo: '', cleared: true } });
  t(day(40), 'cur', 310000, 'Employer Ltd', 'c5');
  t(day(39), 'cur', -100000, 'Monthly saving', null, 'isa');
  t(day(36), 'cur', -14500, 'Octopus Energy', 'c1');
  t(day(33), 'cur', -18600, 'Council', 'c2');
  t(day(30), 'cc', -6420, 'Tesco', 'c0');
  t(day(25), 'cc', -3850, 'Pizza Express', 'c3');
  t(day(22), 'cc', -5800, 'Shell', 'c4');
  t(day(15), 'cur', -23000, 'Card payment', null, 'cc');
  t(day(10), 'cc', -7110, 'Sainsbury’s', 'c0');
  t(day(9), 'cur', 310000, 'Employer Ltd', 'c5');
  t(day(8), 'cur', -100000, 'Monthly saving', null, 'isa');
  t(day(5), 'sav', 1650, 'Interest', 'c6');
  t(day(2), 'cur', -50000, 'Top up saver', null, 'sav');
  applyOp(L, { type: 'upsertSchedule', schedule: { id: 's1', template: { account: 'cur', amount: -14500, payee: 'Octopus Energy', category: 'c1', memo: '', to: null }, freq: 'monthly', anchor: +day(36).slice(8, 10), next: addFrequency(day(36), 'monthly', +day(36).slice(8, 10)), end: null, auto: false } });
  applyOp(L, { type: 'upsertSchedule', schedule: { id: 's2', template: { account: 'cur', amount: -100000, payee: 'Monthly saving', category: null, memo: '', to: 'isa' }, freq: 'monthly', anchor: +day(8).slice(8, 10), next: addFrequency(day(8), 'monthly', +day(8).slice(8, 10)), end: null, auto: true } });
  return L;
}
