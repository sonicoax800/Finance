// Income target: a % of each pot or account each year, in each year's money, against a target that rises with prices
import assert from 'node:assert/strict';
import { demoLedger } from '../src/demo.js';
import { targetPlan } from '../src/target.js';
const today = '2026-12-28';
const L = demoLedger(), dob = L.settings.dob;
const sipp = L.accounts.find((a) => a.name === 'SIPP'), isa = L.accounts.find((a) => a.type === 'isa' && /stocks/i.test(a.name));
const T = targetPlan(L, today, dob, { sources: { [sipp.id]: { pct: 6 }, [isa.id]: { pct: 3 } } });
const s = T.srcs.find((x) => x.id === sipp.id), g = s.growth - s.charge;
// year 1: take 6% of the pot, a quarter tax-free; what's left grows by growth less charges
const r1 = T.rows[0], took = r1.per[sipp.id];
assert.equal(took.cash, Math.round(r1.open[sipp.id] * 0.06));
assert.ok(Math.abs(took.free - took.cash / 4) <= 1);
assert.ok(Math.abs(r1.bal[sipp.id] - (r1.open[sipp.id] - took.cash) * (1 + g / 100)) < 300);
// taking less than it grows: the pot keeps growing
const slow = targetPlan(L, today, dob, { sources: { [sipp.id]: { pct: 3 } } });
assert.ok(slow.rows[10].bal[sipp.id] > slow.rows[0].open[sipp.id], 'a pot taking 3% while growing ~4.75% grows');
// taking more than it grows: it shrinks
assert.ok(T.rows[10].bal[sipp.id] < T.rows[0].open[sipp.id]);
// an ISA is tax-free
assert.equal(r1.per[isa.id].free, r1.per[isa.id].cash);
// the target rises with prices
assert.ok(T.rows[10].target > T.rows[0].target * 1.2);
assert.equal(T.rows[0].target, Math.round(450000 * 12 * T.rows[0].k));
// the hint: taking that % meets the first year's target
assert.ok(T.firstShort && T.hint);
const H = targetPlan(L, today, dob, { sources: { [sipp.id]: { pct: T.hint.pct }, [isa.id]: { pct: 3 } } });
assert.ok(H.rows[0].diff >= -1200, 'the suggested % meets the target: ' + H.rows[0].diff);
// a higher charge from a date leaves less
const base6 = targetPlan(L, today, dob, { sources: { [sipp.id]: { pct: 6 } } });
sipp.pension.charge2 = '0.999'; sipp.pension.chargeFrom = '2030-01-01';
const C = targetPlan(L, today, dob, { sources: { [sipp.id]: { pct: 6 } } });
assert.ok(C.srcs.find((x) => x.id === sipp.id).bal < base6.srcs.find((x) => x.id === sipp.id).bal);
assert.ok(C.charges > base6.charges);
// ages: nothing taken before the from-age
const A = targetPlan(L, today, dob, { sources: { [isa.id]: { pct: 4, fromAge: T.fromAge + 5 } } });
assert.ok(!A.rows[0].per[isa.id] && A.rows[5].per[isa.id]);
console.log('INCOME TARGET OK');
