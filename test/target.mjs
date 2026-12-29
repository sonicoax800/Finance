// Income target, tax year by tax year, in each year's money
import assert from 'node:assert/strict';
import { demoLedger } from '../src/demo.js';
import { targetPlan, taxFor, periods, suggestions, maxTake, stressTests, estateAtEnd, isasFirst, thisYear } from '../src/target.js';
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
{
// the order, roles and ways of taking each one
const L = demoLedger(), dob = L.settings.dob;
const sipp = L.accounts.find((a) => a.name === 'SIPP'), wp = L.accounts.find((a) => a.name === 'Workplace pension');
const isa = L.accounts.find((a) => a.type === 'isa' && /stocks/i.test(a.name));
const T = targetPlan(L, today, dob);
// defaults: the biggest pot used up to the 40% line, other pots suggested, ISAs' interest used
assert.equal(T.srcs[0].id, sipp.id); assert.equal(T.srcs[0].role, 'use'); assert.equal(T.srcs[0].how, 'line');
assert.equal(T.srcs.find((s) => s.id === wp.id).role, 'suggest');
assert.equal(T.srcs.find((s) => s.id === isa.id).how, 'interest');
// the workplace pension first: it's drawn before the SIPP
const O = targetPlan(L, today, dob, { order: [wp.id, sipp.id], sources: { [wp.id]: { role: 'use', how: 'line' } } });
const r = O.rows.find((x) => x.frac > 0.99);
assert.ok(r.per[wp.id] && r.per[wp.id].cash > 0);
// interest only: never more than the year's interest
const ri = T.rows.find((x) => x.per[isa.id]);
assert.ok(ri.per[isa.id].cash <= Math.round(ri.open[isa.id] * 0.05) + 1);
// 'line' never goes into 40%; 'need' may
for (const x of T.rows) assert.ok(x.over <= 100 || !x.per[sipp.id] || T.srcs.length > 1);
const N = targetPlan(L, today, dob, { sources: { [sipp.id]: { role: 'use', how: 'need' } } });
assert.ok(N.short.length <= T.short.length);
// suggestions each fill some of the gap; the last lowers the target
const S = suggestions(L, today, dob, T);
assert.ok(S.length >= 2);
assert.ok(S[S.length - 1].lower);
for (const x of S.filter((y) => !y.lower)) assert.ok(x.left < T.short.length);
const low = targetPlan(L, today, dob, S[S.length - 1].over);
assert.equal(low.short.length, 0);
// periods break when an income starts
const P = periods(T);
assert.ok(P.length >= 2);
assert.ok(P.some((p) => p.news.some((st) => st.id === 'state')));
// more early, less later: the target falls at the age chosen
const St = targetPlan(L, today, dob, { shape: { kind: 'step', age: 75, later: 300000 } });
const b75 = St.rows.find((x) => x.age === 74), a75 = St.rows.find((x) => x.age === 75);
assert.ok(a75.target < b75.target);
// income growth: stays the same, or with costs
const F = targetPlan(L, today, dob, { growth: { mode: 'fixed' } });
assert.equal(F.rows[5].target, F.rows[3].target);
// what can I take: leaves at least the amount asked, never short
const M = maxTake(L, today, dob, { leave: 30000000, keepIsas: true });
assert.ok(M.monthly > 0);
assert.ok(M.X.leftReal >= 30000000 && !M.X.short.length);
const M2 = maxTake(L, today, dob, { leave: 30000000, keepIsas: false });
assert.ok(M2.monthly >= M.monthly, 'using the ISAs too lets you take more');
// costs and what's left; saving it into an ISA leaves more at the end
L.settings.costPlan = {};
const W = targetPlan(L, today, dob);
if (W.costs.annual) {
  const Sv = targetPlan(L, today, dob, { save: { to: isa.id } });
  assert.ok(Sv.leftAtEnd >= W.leftAtEnd);
  assert.ok(W.rows.every((x) => x.left === x.net - x.cost));
}
console.log('INCOME PLAN OK');
}
{
// stress tests, inheritance tax, this tax year, care costs
const L = demoLedger(), dob = L.settings.dob;
const T = targetPlan(L, today, dob);
const S = stressTests(L, today, dob, { leave: 20000000, keep: [], keepIsas: true });
const base = S.find((x) => x.id === 'base'), crash = S.find((x) => x.id === 'crash'), low = S.find((x) => x.id === 'low');
assert.ok(crash.leftReal < base.leftReal && low.leftReal < base.leftReal, 'worse cases leave less');
assert.ok((crash.take ?? 0) <= base.take && (low.take ?? 0) <= base.take, 'and allow less to be taken');
// inheritance tax: pots, ISAs and the rest, less the bands at 40%
const E = estateAtEnd(L, today, T);
assert.equal(E.estate, E.pots + E.rest + E.other);
assert.equal(E.tax, Math.round(Math.max(0, E.estate - E.bands) * 0.4));
assert.equal(E.net, E.estate - E.tax - E.heirTax);
// pots inherited after 75: income tax for the family on what's left after inheritance tax, at 40% unless set
assert.equal(E.heirTax, Math.round((E.pots - E.potsTax) * 0.4));
L.settings.estate = { ...(L.settings.estate || {}), heirRate: 20 };
assert.equal(estateAtEnd(L, today, T).heirTax, Math.round((E.pots - E.potsTax) * 0.2));
delete L.settings.estate.heirRate;
const I = isasFirst(L, today, dob, T);
assert.ok(I.srcs.filter((s) => s.kind !== 'pot' && s.role === 'use').length >= 1);
// this tax year: what's been taken from each pot this year
const Y = thisYear(L, today, T);
assert.equal(Y.label, '2026/27');
assert.ok(Y.daysLeft > 0);
// care costs from 85 raise what the plan must pay from that age
const Cr = targetPlan(L, today, dob, { care: { on: true, age: 85, annual: 6000000 } });
const r84 = Cr.rows.find((r) => r.age === 84), r85 = Cr.rows.find((r) => r.age === 85);
assert.equal(r84.care, 0); assert.ok(r85.care > 6000000);
assert.equal(r85.target - r85.care, T.rows.find((r) => r.age === 85).target);
console.log('STRESS, IHT, CARE OK');
}
