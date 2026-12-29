// Delete one account's transactions between two dates: only that account changes
import assert from 'node:assert/strict';
import { demoLedger } from '../src/demo.js';
import { applyOp as apply, balanceOf } from '../src/ledger.js';
import { rangePlan } from '../src/ui-delrange.js';
const L = demoLedger(), today = '2026-12-29';
const card = L.accounts.find((a) => a.type === 'credit');
const others = L.accounts.filter((a) => a.id !== card.id).map((a) => [a.id, balanceOf(L, a.id, today)]);
const cut = '2026-10-24';
const P = rangePlan(L, card.id, null, cut);
assert.ok(P.hits.length > 0 && P.hits.every((t) => t.date <= cut));
const before = balanceOf(L, card.id, today);
for (const op of [{ type: 'bulkDelete', ids: P.remove }, ...P.keep.map((t) => ({ type: 'upsertTxn', txn: t })), { type: 'upsertAccount', account: { ...card, opening: (card.opening || 0) + P.effect } }]) apply(L, op);
// nothing left in those dates on the card, newer ones untouched, today's balance kept
assert.equal(L.transactions.filter((t) => (t.account === card.id || t.to === card.id) && t.date <= cut).length, 0);
assert.ok(L.transactions.some((t) => (t.account === card.id || t.to === card.id) && t.date > cut));
assert.equal(balanceOf(L, card.id, today), before);
// every other account exactly as it was, transfers kept there as ordinary payments
for (const [id, bal] of others) assert.equal(balanceOf(L, id, today), bal, id);
console.log('DELETE BY DATE OK');
