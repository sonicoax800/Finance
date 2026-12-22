import assert from 'node:assert/strict';
import { emptyLedger, applyOp, addFrequency } from '../src/ledger.js';
import { checkup } from '../src/health.js';
const L = emptyLedger();
const A = (a) => applyOp(L, { type: 'upsertAccount', account: { closed: false, opening: 0, type: 'current', ...a } });
A({ id: 'c', name: 'FD Current' }); A({ id: 's', name: 'Saver', type: 'savings' });
applyOp(L, { type: 'upsertCategory', category: { id: 'g', name: 'Groceries' } });
applyOp(L, { type: 'upsertCategory', category: { id: 'e', name: 'Eating out' } });
applyOp(L, { type: 'upsertCategory', category: { id: 'w', name: 'Bills: Water' } });
let n = 0; const T = (t) => applyOp(L, { type: 'upsertTxn', txn: { id: 't' + (++n), to: null, category: null, memo: '', ...t } });
// monthly water bill, 6 times, on the 1st
let d = '2026-07-01';
for (let i = 0; i < 6; i++) { T({ date: d, account: 'c', amount: -4500, payee: 'Bristol Wessex Water', category: 'w' }); d = addFrequency(d, 'monthly', 1); }
// a duplicate grocery line
T({ date: '2026-12-10', account: 'c', amount: -2310, payee: 'Tesco', category: 'g' });
T({ date: '2026-12-10', account: 'c', amount: -2310, payee: 'TESCO', category: 'g' });
// transfer entered on both sides
T({ date: '2026-12-05', account: 'c', amount: -100000, payee: 'Transfer to saver' });
T({ date: '2026-12-06', account: 's', amount: 100000, payee: 'From FD Current' });
// uncategorised
T({ date: '2026-12-12', account: 'c', amount: -1200, payee: 'Amazon' });
// mixed categories: Tesco mostly groceries
for (const dd of ['2026-09-03', '2026-10-03', '2026-11-03']) T({ date: dd, account: 'c', amount: -5000 - n, payee: 'Tesco', category: 'g' });
T({ date: '2026-08-15', account: 'c', amount: -900, payee: 'Tesco', category: 'e' });
// learned: Pret changed to Eating out twice
T({ id: 'p1', date: '2026-12-01', account: 'c', amount: -650, payee: 'Pret A Manger', category: 'g' });
T({ id: 'p2', date: '2026-12-08', account: 'c', amount: -700, payee: 'Pret A Manger', category: 'g' });
applyOp(L, { type: 'upsertTxn', txn: { ...L.transactions.find((t) => t.id === 'p1'), category: 'e' } });
applyOp(L, { type: 'bulkPatch', patches: [{ id: 'p2', category: 'e' }] });

const r = checkup(L, '2026-12-22');
assert.equal(r.duplicates.length, 1, 'tesco duplicate');
assert.equal(r.oneSided.length, 1, 'one-sided transfer');
assert.equal(r.uncategorised.length, 1, 'Amazon only');
assert.equal(r.recurring.length, 1); assert.equal(r.recurring[0].freq, 'monthly'); assert.equal(r.recurring[0].next, '2027-01-01');
const learned = r.rules.find((x) => x.kind === 'learned'); assert.ok(learned && learned.payee === 'Pret A Manger' && learned.category === 'e');
const mixed = r.rules.find((x) => x.kind === 'mixed'); assert.ok(mixed && mixed.category === 'g' && mixed.others.length === 1);
// once scheduled, the suggestion goes
applyOp(L, { type: 'upsertSchedule', schedule: { id: 'sw', template: r.recurring[0].template, freq: 'monthly', anchor: 1, next: '2027-01-01', end: null, auto: false } });
applyOp(L, { type: 'dismiss', key: r.duplicates[0].key });
const r2 = checkup(L, '2026-12-22');
assert.equal(r2.recurring.length, 0); assert.equal(r2.duplicates.length, 0);
console.log('HEALTH OK');
