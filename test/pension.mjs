import assert from 'node:assert/strict';
import { emptyLedger, applyOp } from '../src/ledger.js';
import { potGrowth, dbGrowth, xirr, pensionSummary, earliestAccess, ageOn, growthSeries } from '../src/pension.js';
// xirr: 1000 -> 1100 over a year = 10%
assert.ok(Math.abs(xirr([{ date: '2024-01-01', amount: -1000 }, { date: '2025-01-01', amount: 1100 }]) - 0.0998) < 0.002);
const L = emptyLedger();
applyOp(L, { type: 'upsertAccount', account: { id: 'c', name: 'Current', type: 'current', opening: 0 } });
applyOp(L, { type: 'upsertAccount', account: { id: 'p', name: 'Aviva SIPP', type: 'pension', opening: 0, ras: true, pension: { kind: 'dc', accessDate: '2030-06-01' } } });
applyOp(L, { type: 'upsertAccount', account: { id: 'd', name: 'Company scheme', type: 'pension', opening: 0, pension: { kind: 'db', accessDate: '2032-03-01' } } });
const V = (id, account, date, extra) => applyOp(L, { type: 'upsertValuation', valuation: { id, account, date, ...extra } });
V('v1', 'p', '2023-01-01', { value: 10000000 });
// pays 400 a month from current, grossed to 500
for (let m = 1; m <= 12; m++) applyOp(L, { type: 'upsertTxn', txn: { id: 'k' + m, date: `2023-${String(m).padStart(2, '0')}-15`, account: 'c', amount: -40000, to: 'p', payee: 'SIPP' } });
V('v2', 'p', '2024-01-01', { value: 10000000 + 600000 + 500000 }); // 6,000 paid in, 5,000 growth
V('v3', 'p', '2025-01-01', { value: 11100000 * 1.08 });
const g = potGrowth(L, 'p');
assert.equal(g.periods[0].paid, 600000);
assert.equal(g.periods[0].gain, 500000);
assert.ok(g.periods[0].pa > 0.045 && g.periods[0].pa < 0.055, 'about 5% with money paid in through the year: ' + g.periods[0].pa);
assert.ok(Math.abs(g.periods[1].pa - 0.08) < 0.002);
V('d1', 'd', '2022-04-05', { pension: 1200000, lump: 3600000, value: null });
V('d2', 'd', '2025-04-05', { pension: 1310000, lump: 3900000, value: 32000000 });
const dg = dbGrowth(L, 'd');
assert.ok(Math.abs(dg.overall.pa - Math.pow(1310000 / 1200000, 1 / 3) + 1) < 0.002);
const s = pensionSummary(L, '2026-12-22', '1972-03-10');
assert.equal(s.list.length, 2); assert.equal(s.yearlyTotal, 1310000); assert.equal(s.timeline[0].a.id, 'p');
assert.equal(s.timeline[0].ageAtAccess, 58);
assert.deepEqual(earliestAccess('1972-03-10'), { date: '2027-03-10', age: 55, window: '2028-04-05' });
assert.equal(earliestAccess('1975-01-01').age, 57);
assert.equal(ageOn('1972-03-10', '2027-03-09'), 54);
assert.ok(growthSeries(L, 'p', '2026-12-22').length > 40);
assert.ok(growthSeries(L, 'd', '2026-12-22').length > 30);
console.log('PENSION OK');
