// Payslips, P60s and P11Ds: lines read from text, pages grouped, years totalled and checked
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { lineItems, payslipItems, guessMap, readPayslip, payslipMeta, readP60, readP11D, groupPages, fileNameFor, byYear, p60Check, allowance, codeAllowance, pageKind } from '../src/payslip.js';
const here = new URL('.', import.meta.url).pathname;
const slip = readFileSync(here + 'fixtures/payslips.txt', 'utf8');

// two columns on one line make two items; several figures on one line stay with their label
assert.deepEqual(lineItems('Basic Salary   7,291.67               PAYE Tax   1,766.42').map((x) => [x.label, x.amounts]), [['Basic Salary', [729167]], ['PAYE Tax', [176642]]]);
assert.deepEqual(lineItems('Overtime 10.00 25.50 255.00')[0].amounts, [1000, 2550, 25500]);
// the guesses add up, with the pay parts not counted twice beside the total
const map = guessMap(payslipItems(slip));
const r = readPayslip(slip, map);
assert.equal(r.gross, 760417); assert.equal(r.tax, 176642); assert.equal(r.ni, 25891); assert.equal(r.penEe, 57031); assert.equal(r.penEr, 91146); assert.equal(r.net, 500853);
assert.ok(r.balanced);
assert.equal(r.unknown.length, 0);
assert.deepEqual([r.date, r.code, r.sacrifice], ['2026-11-28', '1257L', true]);
// a line it hasn't seen is reported, not counted
const bonus = readPayslip(slip.replace('Car Allowance   312.50', 'Car Allowance   312.50\nBonus   1,000.00'), map);
assert.ok(bonus.unknown.some((u) => /Bonus/.test(u.label)));
assert.equal(payslipMeta('Pay date 31st March 2026 Tax code: K475').code, 'K475');

// P60 and P11D
const p60 = readP60(readFileSync(here + 'fixtures/p60.txt', 'utf8'));
assert.deepEqual([p60.ty, p60.pay, p60.tax, p60.code, p60.ni, p60.payTotal], [2025, 9123000, 2260420, '1257L', 311044, 9123000]);
const p11d = readP11D(readFileSync(here + 'fixtures/p11d.txt', 'utf8'));
assert.equal(p11d.ty, 2025); assert.equal(p11d.items.medical, 131000); assert.equal(p11d.total, 131000);
assert.equal(pageKind('P60 End of year certificate'), 'p60');

// pages of one big PDF: a two-page payslip stays together, each document named by date or year
const page = (d) => slip.replace('28/11/2026', d);
const docs = groupPages([page('28/10/2026'), page('28/11/2026'), 'Payslip continued  Pay Date: 28/11/2026\nMessages', readFileSync(here + 'fixtures/p60.txt', 'utf8')], map);
assert.deepEqual(docs.map((d) => [d.kind, d.pages]), [['payslip', [0]], ['payslip', [1, 2]], ['p60', [3]]]);
assert.deepEqual(docs.map(fileNameFor), ['Payslip 2026-10-28.pdf', 'Payslip 2026-11-28.pdf', 'P60 2025-26.pdf']);

// a year: twelve payslips against the P60, a missing month noticed
const mk = (date, extra = {}) => ({ id: date, date, gross: 760417, tax: 176642, ni: 25891, penEe: 57031, penEr: 91146, net: 500853, code: '1257L', ...extra });
const dates = Array.from({ length: 12 }, (_, i) => { const m = 4 + i, y = m > 12 ? 2026 : 2025; return `${y}-${String(m > 12 ? m - 12 : m).padStart(2, '0')}-28`; });
const P = { slips: dates.map((d) => mk(d)), p60s: [{ ty: 2025, pay: 760417 * 12, tax: 176642 * 12, code: '1257L', ni: null }], p11ds: [], dbInput: {}, map: {} };
const Y = byYear(P);
assert.equal(Y[0].slips.length, 12); assert.equal(Y[0].missing.length, 0);
assert.ok(p60Check(Y[0]).ok);
const short = { ...P, slips: P.slips.filter((s) => s.date !== '2026-03-28') };
const Y2 = byYear(short);
assert.deepEqual(Y2[0].missing, ['2026-03']);
assert.equal(p60Check(Y2[0]).ok, false);
assert.match(p60Check(Y2[0]).note, /missing/);

// pension allowance: this year's first, then unused from the three years before, oldest first
const A = allowance(P, '2026-12-29');
assert.equal(A.now.label, '2026/27');
const paid = (57031 + 91146) * 12;
assert.equal(A.years.find((x) => x.label === '2025/26').unused, 6000000 - paid);
assert.equal(A.total, 6000000 + 6000000 - paid);
const big = allowance({ ...P, slips: [...P.slips, mk('2026-05-28', { penEe: 8000000, penEr: 0 })] }, '2026-12-29');
assert.equal(big.now.unused, 0); // £80,000 paid in: this year's £60,000 is used first
assert.equal(big.years.find((x) => x.label === '2025/26').unused, 6000000 - paid - (8000000 - 6000000)); // the £20,000 over comes from 2025/26
// tax codes
assert.equal(codeAllowance('1257L'), 1257000); assert.equal(codeAllowance('S1126L'), 1126000); assert.equal(codeAllowance('K475'), -475000); assert.equal(codeAllowance('BR'), null);
console.log('PAY RECORDS OK');
