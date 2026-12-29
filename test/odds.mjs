// Will it last? The plan on real UK history and on random runs made from it
import assert from 'node:assert/strict';
import { demoLedger } from '../src/demo.js';
import { HIST_FROM, HIST_TO, SHARES, INFL } from '../src/history-uk.js';
import { randomPaths, historyPaths, odds, safeAmount, history, levers, runJob } from '../src/odds.js';
import { targetPlan, BANDS_FROZEN_TO } from '../src/target.js';
const today = '2026-12-29';
const L = demoLedger(), dob = L.settings.dob;
const set = (patch) => { L.settings.penTarget = { ...(L.settings.penTarget || {}), ...patch }; };
set({ monthly: 280000 });

// the data: 1900 to 2020, with the 1974 crash and 1975 inflation where they should be
assert.equal(SHARES.length, HIST_TO - HIST_FROM + 1);
assert.ok(SHARES[1974 - HIST_FROM] < -0.45 && SHARES[1975 - HIST_FROM] > 1);
assert.ok(INFL[1975 - HIST_FROM] > 0.2);

// random runs come back the same each time (so comparisons are fair), in runs of real years
const a = randomPaths(5, 30), b = randomPaths(5, 30);
assert.deepEqual(a, b);
assert.equal(a[0].shares.length, 30);
assert.ok(a[0].shares.every((x) => SHARES.includes(x)));
// every start year with a full run after it
assert.equal(historyPaths(30).length, HIST_TO - HIST_FROM + 1 - 30 + 1);
assert.equal(historyPaths(30)[0].year, HIST_FROM);

// a flat path: no growth, no inflation; pots only go down by what's taken and charged
const flat = (n) => ({ shares: Array(n).fill(0), gilts: Array(n).fill(0), cash: Array(n).fill(0), infl: Array(n).fill(0) });
const T = targetPlan(L, today, dob, { path: flat(40), untilAge: 90 });
const t0 = T.rows[1], t1 = T.rows[2];
assert.equal(t0.target, t1.target, 'no inflation: the target stays the same');
for (const s of T.srcs) if (t1.open[s.id] && !t1.per[s.id]) assert.ok(t1.bal[s.id] <= t1.open[s.id] + 1, `${s.a.name} grew on a flat path`);

// tax thresholds follow that path's prices after the freeze
const hot = { ...flat(40), infl: Array(40).fill(0.1) };
const H = targetPlan(L, today, dob, { path: hot, untilAge: 90 });
const h0 = H.rows.find((r) => r.y > BANDS_FROZEN_TO), h5 = H.rows[H.rows.indexOf(h0) + 5];
assert.ok(h5.limit > h0.limit * 1.55, 'thresholds should rise with 10% inflation');

// guardrails: the year after investments fall, the target is cut, but not below the floor
const crash = { ...flat(40), shares: [-0.3, ...Array(39).fill(0)], gilts: [-0.3, ...Array(39).fill(0)] };
const G = targetPlan(L, today, dob, { path: crash, untilAge: 90, guard: { cut: 10, floor: 0 } });
assert.equal(G.rows[1].guarded, 'cut');
assert.ok(Math.abs(G.rows[1].target - G.rows[2].target * 0.9) < 200);
const F = targetPlan(L, today, dob, { path: crash, untilAge: 90, guard: { cut: 50, floor: 250000 } });
assert.ok(Math.abs(F.rows[1].target - 250000 * 12 * F.rows[1].k) < 200, 'floor holds');

// the odds: lower targets last more often
const hi = odds(L, today, dob, { runs: 200, monthly: 320000 }), lo = odds(L, today, dob, { runs: 200, monthly: 220000 });
assert.ok(lo.pct >= hi.pct && lo.pct > 0);
assert.equal(hi.fan.length, hi.ages.length);
assert.ok(hi.fan.every((x) => x.p10 <= x.p50 && x.p50 <= x.p90));
// a safe amount is lower the surer you want to be
const s80 = safeAmount(L, today, dob, 80, { runs: 150 }), s95 = safeAmount(L, today, dob, 95, { runs: 150 });
assert.ok(s95.monthly <= s80.monthly && s95.monthly > 0);
const check = odds(L, today, dob, { runs: 150, monthly: s95.monthly });
assert.ok(check.pct >= 94, `safe amount at 95% lasts in ${check.pct}%`);
// planning to a later age lowers the odds or leaves them the same
assert.ok(odds(L, today, dob, { runs: 200, age: 95 }).pct <= odds(L, today, dob, { runs: 200, age: 85 }).pct);
// every start year
const Y = history(L, today, dob, {});
assert.equal(Y.years.length, HIST_TO - HIST_FROM + 1 - Y.len + 1);
assert.ok(Y.worst.every((w) => !w.ok));
// levers, each tried on the same futures; spending less never lowers the odds
const V = levers(L, today, dob, { runs: 150 });
const less = V.levers.find((x) => x.id === 'less');
assert.ok(less && less.pct >= V.now.pct);
assert.ok(V.levers.find((x) => x.id === 'guard'));
// the worker's entry point
assert.ok(runJob('odds', L, today, dob, { runs: 50 }).n === 50);
console.log('ODDS OK');
