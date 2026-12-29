// Fuller tax (Scottish rates, dividends and gains, the family's tax on pots), crystallised money,
// lump sums, and the 6 April review
import assert from 'node:assert/strict';
import { demoLedger } from '../src/demo.js';
import { estimateTax, scottishRates } from '../src/tax.js';
import { targetPlan, taxFor, reviewYear, snapshotFor } from '../src/target.js';
const today = '2026-12-29';

// Scottish rates, 2026/27, on £50,000 of pension: 19/20/21/42 bands above the allowance
const sc = estimateTax(2026, { other: 5000000, scot: true }).other.tax;
assert.equal(Math.round(sc), Math.round(396700 * 0.19 + (1695600 - 396700) * 0.2 + (3109200 - 1695600) * 0.21 + (3743000 - 3109200) * 0.42));
assert.ok(estimateTax(2026, { other: 2000000, scot: true }).other.tax < estimateTax(2026, { other: 2000000 }).other.tax, 'starter rate below £16,537');
// savings and dividends stay at UK rates
assert.equal(estimateTax(2027, { other: 2000000, savings: 500000, scot: true }).savings.tax, estimateTax(2027, { other: 2000000, savings: 500000 }).savings.tax);
// the line where higher rate starts is lower in Scotland
assert.equal(taxFor(2027, 0, 0, 0.025, 1, { scot: true }).limit, 1257000 + scottishRates(2027).higherFrom);
// the personal allowance tapers away over £100,000
assert.equal(estimateTax(2026, { other: 11000000 }).personalAllowance, 1257000 - 500000);
// dividends and gains in the plan's tax
const plain = taxFor(2027, 3000000, 0, 0.025, 1), withDiv = taxFor(2027, 3000000, 0, 0.025, 1, { dividends: 200000, gains: 1000000 });
assert.equal(withDiv.cgt, Math.round((1000000 - 300000) * 0.18));
assert.equal(withDiv.divTax, Math.round((200000 - 50000) * 0.1075));
assert.equal(withDiv.tax - plain.tax, withDiv.cgt + withDiv.divTax);

const L = demoLedger(), dob = L.settings.dob;
const base = targetPlan(L, today, dob, {});
const y0 = base.rows[0].y;
// Scottish taxpayer: more tax on the same plan
L.settings.scottish = true;
const S = targetPlan(L, today, dob, {});
assert.ok(S.tax > base.tax && S.scot);
delete L.settings.scottish;

// an investment account used first: gains are taxed when sold, dividends each year
L.settings.penTarget = { ...(L.settings.penTarget || {}), order: ['gia'], sources: { gia: { role: 'use', how: 'capital', cost: 0 } } };
const G = targetPlan(L, today, dob, {});
const g0 = G.rows[0];
assert.ok(g0.per.gia?.cash > 0 && g0.gains > 0, 'selling from the investment account makes a gain');
assert.ok(g0.gains <= g0.per.gia.cash);
assert.ok(G.divTax > 0);
L.settings.penTarget.sources.gia.cost = 1e12; // paid more than it's worth: no gain
assert.equal(targetPlan(L, today, dob, {}).rows[0].gains, 0);
delete L.settings.penTarget;

// money already in drawdown is taken first and taxed in full
const sipp = L.accounts.find((a) => a.id === 'sipp');
sipp.pension = { ...sipp.pension, crys: 100000000 };
const C = targetPlan(L, today, dob, {});
const c0 = C.rows[0].per.sipp;
assert.ok(c0 && c0.cash > 0);
assert.ok(c0.free < Math.round(c0.cash / 4) - 1, 'less tax-free when crystallised money goes first');
assert.ok(C.rows[0].crys.sipp < C.srcs.find((s) => s.id === 'sipp').start);
delete sipp.pension.crys;

// tax-free cash as a lump sum into the ISA, the rest left invested and taxed in full
sipp.pension = { ...sipp.pension, tfcWay: 'lump', lumpYear: y0, lumpTo: 'ss' };
const M = targetPlan(L, today, dob, {});
const lump = M.rows[0].lumps.find((l) => l.id === 'sipp');
const start = M.srcs.find((s) => s.id === 'sipp').start;
assert.ok(lump && Math.abs(lump.amount - Math.min(Math.round(start / 4), M.tfcAllowance)) <= 1);
assert.ok(M.rows.every((r) => !r.per.sipp || r.per.sipp.free === 0), 'nothing more tax-free after the lump sum');
assert.ok(M.rows[0].open.ss > base.rows[0].open.ss || M.rows[0].bal.ss > base.rows[0].bal.ss, 'the ISA gets the lump sum, up to the limit');
sipp.pension.tfcWay = 'none';
assert.ok(targetPlan(L, today, dob, {}).rows.every((r) => !r.per.sipp || r.per.sipp.free === 0));
delete sipp.pension.tfcWay; delete sipp.pension.lumpYear; delete sipp.pension.lumpTo;

// the 6 April review: save this year, and next April it's compared
const T = targetPlan(L, '2035-06-01', dob, {});
const snap = snapshotFor(L, '2035-06-01', T, { odds: 88 });
assert.equal(snap.ty, 2035);
assert.ok(Object.keys(snap.planned).length === T.srcs.length);
L.settings.planReviews = [snap];
const R = reviewYear(L, '2036-04-20', targetPlan(L, '2036-04-20', dob, {}));
assert.ok(R.due && R.back && R.back.label === '2035/36');
assert.ok(R.back.lines.length > 0 && R.back.last.odds === 88);
assert.ok(R.back.growth == null || isFinite(R.back.growth));
L.settings.planReviews.push({ ...snap, ty: 2036, date: '2036-04-20' });
assert.ok(!reviewYear(L, '2036-05-01', targetPlan(L, '2036-05-01', dob, {})).due);
console.log('RELEASE 2 TAX, DRAWDOWN, REVIEW OK');
