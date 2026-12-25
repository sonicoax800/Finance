import assert from 'node:assert/strict';
import { demoLedger } from '../src/demo.js';
import * as R from '../src/retire.js';
const L = demoLedger(); const today = '2026-12-24', dob = '1970-05-12';
assert.equal(R.spaDate('1960-09-10'), '2027-03-10'); assert.equal(R.spaDate('1960-04-15'), '2026-05-15');
assert.equal(R.spaDate('1961-02-20'), '2028-01-20'); assert.equal(R.spaDate('1958-01-01'), '2024-01-01'); assert.equal(R.spaDate('1970-05-12'), '2037-05-12');
const pr = R.projectPot(L, 'sipp', today, '2035-05-12');
assert.ok(pr.real > pr.now && pr.nominal > pr.real);
const p = R.incomePlan(L, today, dob);
assert.equal(p.rows[0].age, 62); assert.equal(p.pots[0].from, '2032-06-01'); assert.ok(p.rows.find((r) => r.age === 62).pots > 0 && p.rows.find((r) => r.age === 62).db === 0); assert.ok(p.rows.find((r) => r.age === 67).state > 0); assert.equal(p.rows.find((r) => r.age === 66).state, 0);
assert.ok(p.lump > 0 && p.lump <= R.LSA);
const fs = L.accounts.find((a) => a.id === 'fs');
const at60 = R.dbAt(fs, { pension: 1000000, lump: 0, atAge: 65 }, dob, '2030-05-12');
assert.ok(Math.abs(at60.factor - 0.8) < 0.001, 'five years early at 4% a year');
const e = R.estate(L, today); assert.ok(e.after > e.before && e.ihtAfter >= e.ihtBefore);
assert.ok(R.taxFreeCash(L, today).left === R.LSA);
console.log('RETIRE OK');
// a final salary pension capped at 2% falls behind 2.5% inflation in today's money
const fsA = L.accounts.find((a) => a.id === 'fs');
fsA.pension.incMode = 'capped'; fsA.pension.incRate = '2';
const p2 = R.incomePlan(L, today, dob);
const at65 = p2.rows.find((r) => r.age === 65).db, at75 = p2.rows.find((r) => r.age === 75).db;
assert.ok(at75 < at65 && Math.abs(at75 / at65 - Math.pow(1.02 / 1.025, 10)) < 0.01, 'capped pension falls in real terms');
assert.ok(p2.rows.find((r) => r.age === 75).nominal > 1.3);
fsA.pension.incMode = 'cpi';
assert.equal(R.incomePlan(L, today, dob).rows.find((r) => r.age === 75).db, R.incomePlan(L, today, dob).rows.find((r) => r.age === 66).db);
// per-pot growth
L.accounts.find((a) => a.id === 'sipp').pension.growth = '7';
assert.equal(R.projectPot(L, 'sipp', today, '2035-05-12').growth, 7);
console.log('INCREASES OK');
{
  const { demoLedger } = await import('../src/demo.js');
  const { incomePlan } = await import('../src/retire.js');
  const L = demoLedger();
  L.settings.penPlan = { retireAge: 65, lastsBy: 'years', lastYears: 25 };
  const P = incomePlan(L, '2026-12-24', L.settings.dob);
  if (P.plan.untilAge !== 90) throw new Error('years: end age ' + P.plan.untilAge);
  if (P.rows.at(-1).age !== 89) throw new Error('years: last row age ' + P.rows.at(-1).age);
  const P2 = incomePlan(L, '2026-12-24', L.settings.dob, { retireAge: 60 });
  if (P2.plan.untilAge !== 85) throw new Error('years with what-if retire age: ' + P2.plan.untilAge);
  console.log('LASTS YEARS OK');
}
{
  const { demoLedger } = await import('../src/demo.js');
  const R2 = await import('../src/retire.js');
  const L = demoLedger(), today = '2026-12-25', dob = L.settings.dob;
  // a typical rate between published ages
  if (R2.annuityRate(62, 'level') !== 7.16) throw new Error('annuity rate interpolation ' + R2.annuityRate(62, 'level'));
  // 6% drawdown from 62 to 67 takes 6% of what's in the pot in the first full year
  const sipp = L.accounts.find((a) => a.id === 'sipp');
  sipp.pension.take = { mode: 'drawdown', phases: [{ from: 62, to: 67, kind: 'pct', value: 6 }] };
  let P = R2.incomePlan(L, today, dob); let x = P.pots.find((p) => p.a.id === 'sipp');
  const potAt63 = x.sim.potAt[63];
  if (Math.abs(x.sim.draw[63] - potAt63 * 0.06) > 2) throw new Error(`6% phase: ${x.sim.draw[63]} vs ${potAt63 * 0.06}`);
  // an annuity bought with the whole pot pays rate × pot, level in pounds so falling in today's money
  sipp.pension.take = { mode: 'annuity', annuityAge: 62, annuityType: 'level', annuityRate: 7 };
  P = R2.incomePlan(L, today, dob); x = P.pots.find((p) => p.a.id === 'sipp');
  if (Math.abs(x.sim.annual - Math.round(x.rest * 0.07)) > 1) throw new Error('annuity amount');
  if (!(x.sim.ann[70] < x.sim.ann[63])) throw new Error('level annuity should fall in today\'s money');
  if (x.sim.left !== 0) throw new Error('annuity leaves nothing in the pot');
  // a heavy drawdown runs the pot out, and says when
  sipp.pension.take = { mode: 'drawdown', phases: [{ from: 62, to: 95, kind: 'pct', value: 30 }] };
  P = R2.incomePlan(L, today, dob);
  sipp.pension.take = { mode: 'drawdown', phases: [{ from: 62, to: 95, kind: 'amount', value: 6000000 }] };
  P = R2.incomePlan(L, today, dob); x = P.pots.find((p) => p.a.id === 'sipp');
  if (!x.sim.runsOut) throw new Error('should run out');
  console.log('ANNUITY AND DRAWDOWN OK');
}
