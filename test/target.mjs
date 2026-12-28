// Income target, tax year by tax year, in each year's money
import assert from 'node:assert/strict';
import { demoLedger } from '../src/demo.js';
import { targetPlan, taxFor } from '../src/target.js';
const today = '2026-12-28';
const L = demoLedger(), dob = L.settings.dob;
const sipp = L.accounts.find((a) => a.name === 'SIPP'), isa = L.accounts.find((a) => a.type === 'isa' && /stocks/i.test(a.name));
const sav = L.accounts.find((a) => a.type === 'savings');
const draw = (r, id) => r.per[id]?.cash || 0;
// tax years: the first is part of a year from the start date
const T0 = targetPlan(L, today, dob, { start: '2027-04-30', sources: { [sipp.id]: { mode: 'fill' } } });
assert.equal(T0.rows[0].label, '2027/28');
assert.ok(T0.rows[0].frac < 1 && T0.rows[0].frac > 0.9);
assert.equal(T0.rows[1].label, '2028/29');
// fill the gap, staying under 40%: never into the higher band, and on target when there's room
const T = targetPlan(L, today, dob, { sources: { [sipp.id]: { mode: 'fill' } } });
for (const r of T.rows) assert.ok(r.over <= 100, `${r.label} taxed at 40%`);
const met = T.rows.filter((r) => r.diff >= -1200);
assert.ok(met.length > 0);
// a quarter of each slice is tax-free
const r1 = T.rows.find((r) => r.per[sipp.id]);
assert.ok(Math.abs(r1.per[sipp.id].free - r1.per[sipp.id].cash / 4) <= 1);
// a % of the pot: a pot taking less than it grows keeps growing
const P = targetPlan(L, today, dob, { sources: { [sipp.id]: { mode: 'pct', pct: 3 } } });
assert.ok(P.rows[10].bal[sipp.id] > P.rows[0].open[sipp.id]);
// ISA interest only: the capital stays the same, the interest is tax-free income
const I = targetPlan(L, today, dob, { sources: { [sipp.id]: { mode: 'off' }, [isa.id]: { mode: 'interest' } } });
const f = I.rows.find((r) => r.frac > 0.99);
assert.equal(f.bal[isa.id], f.open[isa.id]);
assert.ok(draw(f, isa.id) > 0 && f.per[isa.id].free === draw(f, isa.id));
// savings interest is taxed whether you take it or not
assert.ok(f.savingsIncome > 0);
// ISA top-ups each April from savings, within £20,000
const U = targetPlan(L, today, dob, { sources: { [isa.id]: { mode: 'off', topUp: { from: sav.id, amount: 3000000 } } } });
const u = U.rows[0];
assert.equal(u.isaIn, 2000000);
// tax on savings interest uses 2027/28 rates (24% basic); bands frozen to 2030/31 then rising
assert.equal(taxFor(2027, 2000000, 1000000, 0.025).tax, Math.round((2000000 - 1257000) * 0.2 + (1000000 - 100000) * 0.24));
assert.ok(taxFor(2035, 6000000, 0, 0.025).limit > taxFor(2030, 6000000, 0, 0.025).limit);
// the target rises with prices
assert.ok(T.rows[10].target > T.rows[1].target * 1.2);
// charges: a higher charge from a date costs more
const base = targetPlan(L, today, dob, { sources: { [sipp.id]: { mode: 'pct', pct: 6 } } });
sipp.pension.charge2 = '0.999'; sipp.pension.chargeFrom = '2030-01-01';
const C = targetPlan(L, today, dob, { sources: { [sipp.id]: { mode: 'pct', pct: 6 } } });
assert.ok(C.charges > base.charges);
console.log('INCOME TARGET OK');
