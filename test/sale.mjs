// Selling a property, money coming in, delaying the State Pension, living standards
import assert from 'node:assert/strict';
import { demoLedger } from '../src/demo.js';
import { applyOp } from '../src/ledger.js';
import { cgtOn, saleMath, DEFER_RATE } from '../src/sale.js';
import { targetPlan } from '../src/target.js';
import { rlsPlace, RLS } from '../src/rls.js';
const today = '2026-12-30';
// capital gains tax: £3,000 free, 18% in the unused basic-rate band, 24% above
let c = cgtOn(5325000, 3000000, 2026); // £53,250 gain, £30,000 income
assert.equal(c.taxable, 5025000); assert.equal(c.at18, 3770000 - (3000000 - 1257000)); assert.equal(c.tax, Math.round(c.at18 * 0.18 + c.at24 * 0.24));
assert.equal(cgtOn(250000, 0, 2026).tax, 0);
assert.equal(cgtOn(1300000, 6000000, 2026).tax, Math.round(1000000 * 0.24));
const L = demoLedger(), dob = L.settings.dob;
applyOp(L, { type: 'upsertAccount', account: { id: 'fm', name: 'Flat mortgage', type: 'loan', opening: -4800000 } });
applyOp(L, { type: 'upsertAccount', account: { id: 'flat', name: 'Flat', type: 'property', opening: 0, owner: 'joint', property: { mortgage: 'fm' } } });
applyOp(L, { type: 'upsertValuation', valuation: { id: 'vf', account: 'flat', date: '2026-12-01', value: 28500000, note: '' } });
L.settings.couple = { on: true, name: 'Sam', dob: '1968-03-14', monthly: 120000 };
const m = { id: 's', kind: 'sale', property: 'flat', costs: 650000, bought: 16000000, improve: 1200000, date: '2027-05-01', run: 240000 };
const S = saleMath(L, m, today, { me: { 2027: 3000000 }, them: { any: 1800000 } });
assert.equal(S.price, 28500000); assert.equal(S.owed, 4800000); assert.equal(S.gain, 10650000);
assert.equal(S.per.length, 2); assert.equal(S.per[0].gain, 5325000);
assert.equal(S.keep, 28500000 - 650000 - 4800000 - S.cgt);
// completing in March: the next tax year is compared
assert.ok(saleMath(L, { ...m, date: '2027-03-20' }, today, { me: { 2026: 6000000, 2027: 2000000 }, them: { any: 1800000 } }).alt.save > 0);
// the plan: money in adds to the destination, running costs come off spending
const A = targetPlan(L, today, dob, {}), B = targetPlan(L, today, dob, { moneyIn: [m] });
assert.ok(B.rows.some((r) => r.moneyIn > 0)); assert.ok(B.leftReal > A.leftReal);
assert.ok(B.rows.some((r) => r.runSaved > 0));
const C = targetPlan(L, today, dob, { moneyIn: [{ id: 'i', amount: 5000000, date: '2028-06-01' }] });
assert.ok(C.rows.reduce((t, r) => t + r.moneyIn, 0) >= 5000000);
// delaying the State Pension: later, and about 5.8% more for each year
const D0 = targetPlan(L, today, dob, {}), D2 = targetPlan(L, today, dob, { defer: 2 });
const s0 = D0.rows.findIndex((r) => r.state > 0), s2 = D2.rows.findIndex((r) => r.state > 0);
assert.equal(s2 - s0, 2);
const late = s2 + 2, ratio = D2.rows[late].state / D0.rows[late].state;
assert.ok(Math.abs(ratio - (1 + 2 * DEFER_RATE)) < 0.01, `ratio ${ratio}`);
// living standards
assert.match(rlsPlace(5400000, 'two').text, /between moderate and comfortable/);
assert.equal(rlsPlace(1000000, 'two').text, 'below the minimum');
assert.equal(RLS.two.comfortable, 6270000);
console.log('SALE, MONEY IN, DEFER, STANDARDS OK');
