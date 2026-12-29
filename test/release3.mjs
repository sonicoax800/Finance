// Pension statements read from text, the adviser spreadsheet, and the tax working for HMRC's calculator
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { parsePensionStatement, matchPensionAccount, findDates, findAmounts } from '../src/penstatement.js';
import { demoLedger } from '../src/demo.js';
import { targetPlan, planCSV, taxSteps } from '../src/target.js';
const here = new URL('.', import.meta.url).pathname;

// dates and amounts as statements write them
assert.deepEqual(findDates('as at 31st March 2026').map((d) => d.iso), ['2026-03-31']);
assert.deepEqual(findDates('Valuation 05/04/26 and 2026-04-06').map((d) => d.iso), ['2026-04-05', '2026-04-06']);
assert.deepEqual(findDates('April 6, 2026').map((d) => d.iso), ['2026-04-06']);
assert.deepEqual(findAmounts('£331,580.47 and 1,200 GBP').map((a) => a.pence), [33158047, 120000]);

// a made-up pot statement: this year's value, not last year's or the projection
const dc = parsePensionStatement(readFileSync(here + 'fixtures/pension_statement.txt', 'utf8'));
assert.equal(dc.isPension, true);
assert.equal(dc.value, 33158047);
assert.equal(dc.date, '2026-03-31');
assert.equal(dc.charge, 0.319);
assert.equal(dc.policy, 'EXP-0012345');
assert.equal(dc.dbAnnual, null);
// a made-up final salary statement
const db = parsePensionStatement(readFileSync(here + 'fixtures/db_statement.txt', 'utf8'));
assert.equal(db.value, null);
assert.equal(db.dbAnnual, 2130000);
assert.equal(db.dbBuilt, 1845000);
assert.equal(db.npaAge, 65);
assert.equal(db.dbLump, 9600000);
assert.equal(db.date, '2025-12-31');
// not a pension statement
assert.equal(parsePensionStatement('Current account\n01/02/2026 Coffee £3.20').isPension, false);
// matched to your pension by its plan number, or the provider's name
const accts = [{ id: 'a', type: 'pension', name: 'Workplace pot', number: '0012345' }, { id: 'b', type: 'pension', name: 'Royal London pension' }];
assert.equal(matchPensionAccount(accts, dc).id, 'a');
assert.equal(matchPensionAccount(accts, { policy: null, provider: 'Royal London' }).id, 'b');
assert.equal(matchPensionAccount(accts, { policy: null, provider: null }), null);

// the adviser spreadsheet: assumptions, sources, and a line per tax year
const L = demoLedger(), today = '2026-12-29';
const T = targetPlan(L, today, L.settings.dob, {});
const csv = planCSV(L, today, T);
const lines = csv.trim().split('\r\n');
assert.ok(lines[0].startsWith("Mark's Finance System"));
const head = lines.findIndex((l) => l.startsWith('Tax year,'));
assert.ok(head > 0 && lines.length - head - 1 === T.rows.length);
assert.equal(lines[head].split(',').length, lines[head + 1].split(',').length);

// the tax working: the same total as the tax sums, at published rates
const e = taxSteps(2026, { other: 3000000 });
assert.equal(e.total, 348600); // (£30,000 - £12,570) at 20%
assert.equal(taxSteps(2026, { other: 6000000 }).total, 754000 + 389200);
const s = taxSteps(2026, { other: 3000000, scot: true });
assert.equal(s.total, Math.round(396700 * 0.19 + 1298900 * 0.2 + 47400 * 0.21));
assert.equal(s.steps.reduce((t, x) => t + x.tax, 0), s.total);
assert.equal(taxSteps(2026, { other: 11000000 }).est.personalAllowance, 757000);
console.log('RELEASE 3 STATEMENTS, EXPORT, TAX CHECK OK');
