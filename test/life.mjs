// Life tables, lifetime odds, joint odds and the State Pension tests
import assert from 'node:assert/strict';
import { chanceReach, chanceEither, deathAge, survival } from '../src/life.js';
import { demoLedger } from '../src/demo.js';
import { lifeOdds, stateTests } from '../src/odds.js';
import { targetPlan } from '../src/target.js';
const today = '2026-12-30';
const man = { sex: 'm', dob: '1961-12-30', health: 'avg' }, woman = { sex: 'f', dob: '1961-12-30', health: 'avg' };
// life expectancy at 65 near the ONS figures (a little higher, with improvement)
const e = (p) => { const s = survival(p, today); return Object.values(s).reduce((a, v) => a + v, 0) - 0.5; };
assert.ok(e(man) > 18.7 && e(man) < 22, `man ${e(man)}`);
assert.ok(e(woman) > 21.2 && e(woman) < 24.5, `woman ${e(woman)}`);
assert.ok(chanceReach(woman, today, 90) > chanceReach(man, today, 90));
assert.ok(chanceReach({ ...man, health: 'good' }, today, 90) > chanceReach(man, today, 90));
assert.ok(chanceReach({ ...man, health: 'poor' }, today, 90) < chanceReach(man, today, 90));
assert.ok(chanceEither(man, woman, today, 90) > chanceReach(woman, today, 90));
assert.ok(deathAge(man, today, 0.9999) <= 65);
assert.ok(deathAge(man, today, 0.0001) >= 100);
// lifetime odds
const L = demoLedger(), dob = L.settings.dob;
const one = lifeOdds(L, today, dob, { runs: 120 });
assert.equal(one.couple, false); assert.ok(one.pct >= 0 && one.pct <= 100); assert.ok(one.curve.length > 3);
for (let i = 1; i < one.curve.length; i++) assert.ok(one.curve[i].pct <= one.curve[i - 1].pct);
L.settings.couple = { on: true, name: 'Sam', dob: '1968-03-14', monthly: 120000 };
L.accounts.push({ id: 'sam', name: 'Aviva pot', type: 'pension', opening: 0, taxFree: true, owner: 'partner', pension: { kind: 'dc', status: 'deferred' } });
L.valuations.push({ id: 'vs', account: 'sam', date: '2026-12-01', value: 32000000 });
const J = lifeOdds(L, today, dob, { runs: 120 });
assert.equal(J.couple, true); assert.ok(J.pct <= J.both); assert.ok(J.meFirst != null && J.themFirst != null);
L.settings.couple.after = 100;
const J2 = lifeOdds(L, today, dob, { runs: 120 });
assert.ok(J2.pct <= J.pct, 'spending the same after a death is no safer');
delete L.settings.couple;
// State Pension tests
const sp = (t) => targetPlan(L, today, dob, { stateTest: t }).rows.reduce((a, r) => a + r.state, 0);
const base = sp(null);
assert.ok(sp({ later: true }) < base); assert.ok(Math.abs(sp({ cut: true }) - base * 0.8) < base * 0.01);
assert.equal(sp({ none: true }), 0);
L.settings.penTarget = { ...L.settings.penTarget, monthly: 180000 };
const S = stateTests(L, today, dob, { runs: 80, pick: { none: true } });
assert.ok(S.test.pct <= S.now.pct && S.test.safe < S.now.safe && S.test.stateYear === 0);
L.settings.penTarget.stateTest = { none: true }; // kept in the plan: today's rules still today's rules on the test screen
const S2 = stateTests(L, today, dob, { runs: 80, pick: {} });
assert.equal(S2.now.pct, S.now.pct); assert.equal(S2.test, null);
console.log('LIFE AND STATE TESTS OK');
