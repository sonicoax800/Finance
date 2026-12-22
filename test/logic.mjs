import assert from 'node:assert/strict';
import * as L from '../src/ledger.js';
import * as I from '../src/invest.js';
import { estimateTax } from '../src/tax.js';
import * as P from '../src/plan.js';
import * as B from '../src/bankimport.js';

const l = L.emptyLedger();
const op = (o) => L.applyOp(l, o);
op({ type: 'upsertAccount', account: { id: 'gia', name: 'GIA', type: 'investment', opening: 0 } });
op({ type: 'upsertAccount', account: { id: 'cur', name: 'Cur', type: 'current', opening: 1000000 } });
op({ type: 'upsertAccount', account: { id: 'pen', name: 'SIPP', type: 'pension', opening: 0, ras: true } });
op({ type: 'upsertSecurity', security: { id: 'vwrl', name: 'Vanguard FTSE All-World', ticker: 'VWRL', kind: 'etf' } });
op({ type: 'upsertCategory', category: { id: 'div', name: 'Dividends' } });
// HMRC example style: pool
op({ type: 'upsertTxn', txn: { id: 't0', date: '2024-05-01', account: 'cur', amount: -2000000, to: 'gia' } });
op({ type: 'upsertTxn', txn: { id: 'b1', date: '2024-06-01', account: 'gia', amount: -1000000, inv: { action: 'buy', security: 'vwrl', units: 100, price: 100 } } });
op({ type: 'upsertTxn', txn: { id: 'b2', date: '2024-07-01', account: 'gia', amount: -600000, inv: { action: 'buy', security: 'vwrl', units: 50, price: 120 } } });
// sell 60 on 2026-05-10, then buy back 20 on 2026-05-20 (30-day rule)
op({ type: 'upsertTxn', txn: { id: 's1', date: '2026-05-10', account: 'gia', amount: 900000, inv: { action: 'sell', security: 'vwrl', units: 60, price: 150 } } });
op({ type: 'upsertTxn', txn: { id: 'b3', date: '2026-05-20', account: 'gia', amount: -280000, inv: { action: 'buy', security: 'vwrl', units: 20, price: 140 } } });
op({ type: 'upsertTxn', txn: { id: 'd1', date: '2026-06-01', account: 'gia', amount: 5000, category: 'div', inv: { action: 'div', security: 'vwrl' } } });
op({ type: 'setPrices', prices: [{ security: 'vwrl', date: '2026-12-01', price: 160 }] });
const h = I.holdings(l, 'gia');
console.log(h.map((x) => [x.units, x.cost, x.value, x.gain]));
assert.equal(h[0].units, 110);
assert.equal(h[0].value, 1760000);
const cg = I.cgtReport(l, 2026);
console.log(cg.disposals[0]);
// 20 units matched to 30-day buy at 280000*20/20 = 280000; 40 from pool: pool 150 units cost 1,600,000 -> 40 units = 426,666.67
assert.equal(cg.disposals[0].cost, Math.round(280000 + 1600000 * 40 / 150));
assert.equal(cg.disposals[0].gain, 900000 - cg.disposals[0].cost);
assert.deepEqual(cg.disposals[0].rules, ['30-day rule', 'Pool']);
// value includes cash: cash = 2,000,000-1,000,000-600,000+900,000-280,000+5,000 = 1,025,000
assert.equal(I.valueOf(l, 'gia'), 1025000 + 1760000);
// tax report sees dividend
assert.equal(L.taxYearReport(l, 2026).dividend, 5000);
// buys not spending
assert.equal(L.spendingByCategory(l, '2024-01-01', '2026-12-31').length, 0);
// valuations
op({ type: 'upsertTxn', txn: { id: 'p1', date: '2026-04-20', account: 'cur', amount: -400000, to: 'pen' } });
op({ type: 'upsertValuation', valuation: { id: 'v1', account: 'pen', date: '2026-06-30', value: 15000000 } });
op({ type: 'upsertTxn', txn: { id: 'p2', date: '2026-07-20', account: 'cur', amount: -400000, to: 'pen' } });
assert.equal(I.valueOf(l, 'pen'), 15400000);
assert.equal(I.valueOf(l, 'pen', '2026-05-01'), 400000);
const pc = I.pensionContributions(l, 2026);
assert.equal(pc.total, 1000000); // 8,000 net grossed up to 10,000
const pa = I.pensionAllowance(l, 2026);
console.log('pension', pa.current, pa.carryForward);
assert.equal(pa.current.unused, 6000000 - 1000000);
const nw = I.netWorthSeries(l, '2026-12-22');
console.log('nw last', nw[nw.length - 1]);
assert.equal(nw[nw.length - 1].value, L.balanceOf(l, 'cur') + I.valueOf(l, 'gia') + I.valueOf(l, 'pen'));
// tax estimate: 2026/27, salary 60k, savings 3k, dividends 2k, gains 10k
const t = estimateTax(2026, { other: 6000000, savings: 300000, dividends: 200000, gains: 1000000 });
console.log(t.band, t.savings, t.dividends.tax, t.gains);
assert.equal(t.band, 'higher');
assert.equal(t.savings.psa, 50000);
assert.equal(t.savings.tax, Math.round(250000 * 0.4));
assert.equal(t.dividends.tax, Math.round(150000 * 0.3575));
assert.equal(t.gains.tax, Math.round(700000 * 0.24));
const t2 = estimateTax(2026, { other: 1500000, savings: 600000 });
// taxable other = 2430; starting rate 5000-2430=2570; PSA 1000 (basic); taxed = 6000-2570-1000 = 2430 at 20%
assert.equal(t2.savings.startingRate, 257000);
assert.equal(t2.savings.tax, Math.round(243000 * 0.2));
// plan: schedules / upcoming
op({ type: 'upsertSchedule', schedule: { id: 's', template: { account: 'cur', amount: -1500000, payee: 'Big bill', to: null }, freq: 'monthly', anchor: 1, next: '2027-01-01', auto: false } });
const up = P.upcoming(l, '2026-12-22', 60);
console.log(up.rows.map((r) => [r.date, r.after]), up.overdrawn.map((o) => o.date));
assert.equal(up.rows.length, 2);
assert.equal(up.overdrawn[0].date, '2027-01-01');
const fc = P.forecast(l, '2026-12-22', 3);
assert.ok(fc.lowest.value < fc.start);
// budgets
op({ type: 'upsertCategory', category: { id: 'g', name: 'Food: Groceries' } });
op({ type: 'upsertTxn', txn: { id: 'f1', date: '2026-12-05', account: 'cur', amount: -8000, payee: 'Shop', splits: [{ category: 'g', amount: -5000 }, { category: null, amount: -3000 }] } });
op({ type: 'upsertBudget', budget: { id: 'bg', target: 'group:Food', amount: 4000 } });
const bs = P.budgetStatus(l, '2026-12-01', '2026-12-31');
assert.equal(bs[0].spent, 5000); assert.equal(bs[0].left, -1000);
const rp = P.retirementPlan(l, { ...P.retirementDefaults(l), birthYear: 1970, retireAge: 60, monthly: 50000 }, '2026-12-22');
console.log('retire', rp.atRetire, rp.income, rp.runOut);
// bank import
const csv = 'Date,Description,Amount\n"01/12/2026","TESCO STORES 2231, LONDON",-45.20\n02/12/2026,Salary,3000.00\n';
const rows = B.parseCSV(csv);
assert.equal(rows[1][1], 'TESCO STORES 2231, LONDON');
const ofx = '<OFX><CURDEF>GBP<BANKTRANLIST><STMTTRN><TRNTYPE>DEBIT<DTPOSTED>20261201<TRNAMT>-45.20<FITID>abc<NAME>TESCO STORES</STMTTRN></OFX>';
const o = B.parseOFX(ofx);
assert.equal(o.rows[0].amount, -4520);
op({ type: 'upsertRule', rule: { id: 'r', text: 'tesco', category: 'g' } });
assert.equal(B.applyRules(l, o.rows[0]).category, 'g');
assert.equal(B.findDuplicate(l, 'cur', { date: '2026-12-06', amount: -8000 }, new Set())?.id, 'f1');
// reconcile & replaceAll
op({ type: 'reconcile', account: 'cur', ids: ['f1'], date: '2026-12-10', balance: 123 });
assert.ok(l.transactions.find((t) => t.id === 'f1').rec.cur);
const copy = JSON.parse(JSON.stringify(l));
op({ type: 'wipe' }); op({ type: 'replaceAll', ledger: copy });
assert.equal(l.transactions.length, copy.transactions.length);
console.log('LOGIC OK');
{
const P2 = await import('../src/plan.js');
const pay = P2.loanPayment(20000000, 4.5, 300);
console.log('payment', pay);
const am = P2.amortise(20000000, 4.5, pay, '2027-01-01');
assert.ok(am.months === 300 || am.months === 299, am.months);
const am2 = P2.amortise(20000000, 4.5, pay, '2027-01-01', 20000);
assert.ok(am2.months < am.months && am2.totalInterest < am.totalInterest);
const R = await import('../src/reports.js');
const m = R.monthlyReport(l, { from: '2026-12-01', to: '2026-12-31', group: true });
console.log(m.spending.map((r) => [r.name, r.total]));
const ics = (await import('../src/ics.js')).buildICS(l);
assert.ok(ics.text.includes('RRULE:FREQ=MONTHLY') && ics.count >= 1);
console.log(ics.text.split('\r\n').slice(0, 14).join('\n'));
// ops
L.applyOp(l, { type: 'renamePayee', from: 'Shop', to: 'Tesco' });
assert.ok(l.transactions.some((t) => t.payee === 'Tesco'));
L.applyOp(l, { type: 'upsertCategory', category: { id: 'g2', name: 'Food: Supermarket' } });
L.applyOp(l, { type: 'mergeCategory', from: 'g', into: 'g2' });
assert.equal(l.transactions.find((t) => t.id === 'f1').splits[0].category, 'g2');
L.applyOp(l, { type: 'bulkPatch', patches: [{ id: 'f1', cleared: true }] });
L.applyOp(l, { type: 'bulkDelete', ids: ['f1'] });
assert.ok(!l.transactions.some((t) => t.id === 'f1'));
// loan interest schedule
L.applyOp(l, { type: 'upsertAccount', account: { id: 'mort', name: 'Mortgage', type: 'loan', opening: -20000000, loan: { rate: 6 } } });
L.applyOp(l, { type: 'upsertSchedule', schedule: { id: 'li', template: { account: 'mort', calc: 'loanInterest', amount: 0, payee: 'Interest' }, freq: 'monthly', anchor: 1, next: '2026-12-01', auto: true } });
const ops2 = L.autoEnterOps(l, '2026-12-02');
assert.equal(ops2[0].txn.amount, -100000);
console.log('LOANS REPORTS ICS OK');
}
