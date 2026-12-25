// Net worth over time must agree with today's account balances, including accounts that only have an opening balance.
import assert from 'node:assert/strict';
import { demoLedger } from '../src/demo.js';
import { inNetWorth, toBase, currencyOf } from '../src/ledger.js';
import { valueOf, netWorthSeries } from '../src/invest.js';
const L = demoLedger(), today = '2026-12-25';
const sum = L.accounts.filter((a) => !a.closed && inNetWorth(a)).reduce((s, a) => s + toBase(L, valueOf(L, a.id, today), currencyOf(L, a.id)), 0);
assert.equal(Math.round(netWorthSeries(L, today).at(-1).value), Math.round(sum));
console.log('NET WORTH OK');
