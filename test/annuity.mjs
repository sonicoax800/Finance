// An annuity in place of drawdown, and the history to 2025 (made-up demo data)
import assert from 'node:assert/strict';
import { demoLedger } from '../src/demo.js';
import { targetPlan } from '../src/target.js';
import { HIST_FROM, HIST_TO, SHARES, GILTS, CASH, INFL } from '../src/history-uk.js';
import { annuityRate } from '../src/retire.js';
assert.equal(HIST_TO, 2025);
for (const a of [SHARES, GILTS, CASH, INFL]) assert.equal(a.length, HIST_TO - HIST_FROM + 1);
assert.equal(GILTS[2022 - HIST_FROM], -0.24); // the 2022 gilt crash is in
assert.equal(annuityRate(65, 'level'), 8.11);
const L = demoLedger(), today = '2026-12-30', dob = L.settings.dob;
const T0 = targetPlan(L, today, dob, {});
const pot = T0.srcs.filter((s) => s.kind === 'pot').sort((a, b) => b.start - a.start)[0];
const lvl = targetPlan(L, today, dob, { annuity: { id: pot.id, pct: 100, type: 'level', rate: 8 } });
assert.ok(lvl.ann && lvl.ann.buy > 0);
assert.equal(lvl.ann.annual, Math.round(lvl.ann.buy * 0.08));
assert.ok(lvl.ann.lump > 0 && lvl.ann.lump <= Math.round((lvl.ann.buy + lvl.ann.lump) * 0.25) + 1); // a quarter tax-free first
const full = lvl.rows.filter((r) => r.frac === 1 && r.ann > 0);
assert.ok(full.length > 2 && full.every((r) => r.ann === full[0].ann)); // level stays the same
const rpi = targetPlan(L, today, dob, { annuity: { id: pot.id, pct: 100, type: 'rpi', rate: 5.5 } });
const fr = rpi.rows.filter((r) => r.frac === 1 && r.ann > 0);
assert.ok(fr[fr.length - 1].ann > fr[0].ann); // rising with prices
const half = targetPlan(L, today, dob, { annuity: { id: pot.id, pct: 50, type: 'level', rate: 8 } });
assert.ok(Math.abs(half.ann.buy * 2 - lvl.ann.buy) < 10);
// the annuity income is counted as taxable guaranteed income
const r0 = full[0], base = T0.rows.find((r) => r.y === r0.y);
assert.ok(r0.db >= base.db + r0.ann - 1);
console.log('ANNUITY AND HISTORY OK');
