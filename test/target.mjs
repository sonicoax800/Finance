// Income target: guaranteed income first, then pots and accounts fill the gap in order
import assert from 'node:assert/strict';
import { demoLedger } from '../src/demo.js';
import { targetPlan } from '../src/target.js';
const today = '2026-12-28';
const L = demoLedger(), dob = L.settings.dob;
const T = targetPlan(L, today, dob);
assert.equal(T.target, 5400000);
// every year the pots can cover meets the target, within a pound a month
for (const r of T.rows) if (!r.gap) assert.ok(r.net >= r.target - 1200 && r.net <= r.target + 1200, `age ${r.age}: ${r.net}`);
// the top-up falls when the State Pension starts, but income after tax stays on target
const sp = T.rows.find((r) => r.state > 0), before = T.rows[T.rows.indexOf(sp) - 1];
const draw = (r) => Object.values(r.per).reduce((t, x) => t + x.cash, 0);
assert.ok(draw(sp) < draw(before) - 1000000, 'pots pay less once the State Pension starts');
assert.ok(Math.abs(sp.net - before.net) < 2400);
// a quarter of each slice is tax-free
const first = Object.values(T.rows[0].per)[0];
assert.ok(Math.abs(first.free - first.cash / 4) <= 1);
// a set amount from an ISA, every year, before the gap is filled
const isa = L.accounts.find((a) => a.type === 'isa' && /stocks/i.test(a.name)).id;
const F = targetPlan(L, today, dob, { sources: { [isa]: { use: 'fixed', amount: 600000 } } });
assert.equal(F.rows[0].per[isa].cash, 600000);
assert.equal(F.rows[0].per[isa].free, 600000);
assert.ok(draw(F.rows[0]) - 600000 < draw(T.rows[0]) - 600000 + 1, 'pots pay less when the ISA pays a set amount');
// order: the workplace pension first
const wp = L.accounts.find((a) => a.name === 'Workplace pension').id, sipp = L.accounts.find((a) => a.name === 'SIPP').id;
const O = targetPlan(L, today, dob, { order: [wp, sipp] });
assert.ok(O.rows[0].per[wp] && !O.rows[0].per[sipp]);
// tax-free cash first: a lump at the start, then fully taxed slices
const U = targetPlan(L, today, dob, { sources: { [sipp]: { method: 'upfront' } } });
assert.ok(U.srcs.find((s) => s.id === sipp).lump > 0);
assert.equal(U.rows[0].per[sipp].free, 0);
// a higher charge from a date leaves less in the pot
L.accounts.find((a) => a.id === sipp).pension.charge2 = '0.999';
L.accounts.find((a) => a.id === sipp).pension.chargeFrom = '2030-01-01';
const C = targetPlan(L, today, dob);
assert.ok(C.srcs.find((s) => s.id === sipp).start < T.srcs.find((s) => s.id === sipp).start);
assert.ok(C.charges > T.charges);
// a lower target needs less from the pots
const Lo = targetPlan(L, today, dob, { monthly: 300000 });
assert.ok(draw(Lo.rows[0]) < draw(T.rows[0]));
console.log('INCOME TARGET OK');
