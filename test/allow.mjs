// Allowances this tax year: rows, suggestions and the bed and ISA working (made-up demo data)
import assert from 'node:assert/strict';
import { demoLedger } from '../src/demo.js';
import { allowances, bedAndIsa, giftRoom } from '../src/allow.js';
const L = demoLedger(), today = '2026-12-30';
const A = allowances(L, today);
assert.equal(A.year, 2026);
assert.deepEqual(A.rows.map((r) => r.id), ['isa', 'pension', 'cgt', 'div', 'psa', 'gifts']);
const isa = A.rows.find((r) => r.id === 'isa');
assert.equal(isa.limit, 2000000);
assert.equal(isa.left, isa.limit - isa.used);
assert.ok(A.suggestions.some((s) => s.id === 'isa'));
// bed and ISA: the gain moved is covered by the exemption left, and fits the ISA room
const cg = A.rows.find((r) => r.id === 'cgt');
const bed = bedAndIsa(L, today, cg.left, isa.left);
assert.ok(bed && bed.units >= 1);
assert.ok(bed.gain <= cg.left + 1);
assert.ok(bed.value <= isa.left + 1);
// with only £100 of exemption left, fewer units move
const small = bedAndIsa(L, today, 10000, isa.left);
assert.ok(!small || (small.gain <= 10000 + 1 && small.units <= bed.units));
// no exemption or no ISA room: nothing to suggest
assert.equal(bedAndIsa(L, today, 0, isa.left), null);
assert.equal(bedAndIsa(L, today, cg.left, 0), null);
// gifts: this year's £3,000 plus last year's unused part
assert.deepEqual(giftRoom([], 2026), { limit: 600000, used: 0, carry: 300000, left: 600000 });
const g = giftRoom([{ date: '2025-05-01', amount: 100000, kind: 'normal' }, { date: '2026-06-01', amount: 400000, kind: 'normal' }], 2026);
assert.equal(g.limit, 300000 + 200000);
assert.equal(g.used, 400000);
assert.equal(g.left, 100000);
// higher-rate payer gets the pension relief suggestion
L.settings.taxBand = 'higher'; delete L.settings.income;
assert.ok(allowances(L, today).suggestions.some((s) => s.id === 'pension'));
L.settings.taxBand = 'basic';
assert.ok(!allowances(L, today).suggestions.some((s) => s.id === 'pension'));
console.log('ALLOWANCES OK');
