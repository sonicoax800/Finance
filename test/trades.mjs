// Platform CSV import (made-up files in common layouts) and "Is this a refund?"
import assert from 'node:assert/strict';
import { demoLedger } from '../src/demo.js';
import { applyOp } from '../src/ledger.js';
const apply = (L, ...ops) => { for (const o of ops) applyOp(L, o); };
import { readFile, toOps, kindOf, findHeader, guessColumns } from '../src/tradeimport.js';
import { refundAsks, refundLinkOps, refunds } from '../src/fees.js';
import { holdings } from '../src/invest.js';

let n = 0; const uid = (p) => `${p}x${++n}`;
const catFor = (name) => 'cat-' + name;
const fresh = () => { const L = demoLedger(); L.accounts.push({ id: 'isa9', name: 'Test ISA', type: 'isa', opening: 0 }); return L; };

// 1. one amount column, quantity and price columns, ticker (AJ Bell-like, made up)
const A = `Date,Type,Description,Ticker,ISIN,Quantity,Price,Charges,Value
02/12/2026,Buy,Made Up Global Fund Acc,,GB00MADEUP001,120,2.5000,1.50,-301.50
03/12/2026,Buy,Example Plc Ord 10p,EXPL.L,,50,410.20p,9.95,-215.05
10/12/2026,Dividend,Example Plc dividend,EXPL.L,,,,,12.40
15/12/2026,Sell,Example Plc Ord 10p,EXPL,,20,4.30,9.95,76.05
16/12/2026,Payment in,Subscription,,,,,,500.00
20/12/2026,Management fee,Custody charge,,,,,,-3.20
31/12/2026,Interest,Cash interest,,,,,,0.87`;
{
  const L = fresh();
  const f = readFile(L, A, 'ajbell-transactions.csv', 'isa9');
  assert.ok(f.ok, 'reads the file');
  assert.equal(f.platform?.name, 'AJ Bell');
  assert.equal(f.lines.length, 7);
  const [b1, b2, dv, s1, ci, fee, int] = f.lines;
  assert.equal(b1.kind, 'buy'); assert.equal(b1.value, 30150); assert.equal(b1.qty, 120); assert.equal(b1.price, 2.5); assert.equal(b1.fees, 150);
  assert.ok(b1.newSec && b1.status === 'new');
  assert.equal(b2.price, 4.102, 'a price in pence is turned into pounds');
  assert.equal(b2.ticker, 'EXPL');
  assert.equal(dv.kind, 'div'); assert.equal(dv.value, 1240);
  assert.equal(s1.kind, 'sell'); assert.equal(s1.value, 7605);
  assert.equal(ci.kind, 'cashIn'); assert.equal(fee.kind, 'fee'); assert.equal(fee.value, 320); assert.equal(int.kind, 'interest');
  const ops = toOps(L, 'isa9', f.lines, { uid, catFor });
  const secs = ops.filter((o) => o.type === 'upsertSecurity');
  assert.equal(secs.length, 2, 'one new share each, the sell uses the one the buy made');
  apply(L, ...ops);
  const H = holdings(L, 'isa9');
  const ex = H.find((h) => L.securities.find((s) => s.id === h.security)?.ticker === 'EXPL');
  assert.equal(ex.units, 30);
  const txns = L.transactions.filter((t) => t.account === 'isa9');
  assert.equal(txns.length, 7);
  assert.equal(txns.find((t) => t.inv?.action === 'buy' && t.inv.units === 120).amount, -30150);
  assert.equal(txns.find((t) => t.inv?.action === 'fee').amount, -320);
  // importing the same file again: all already in
  const again = readFile(L, A, 'ajbell-transactions.csv', 'isa9');
  assert.equal(again.lines.filter((x) => x.status === 'have').length, 7, 'second time everything is already in');
  assert.ok(again.lines.every((x) => !x.newSec || x.sec), 'matched to the shares made the first time');
}
// 2. money in and out in separate columns, a preamble before the headings, SEDOL, "Bought 100 @ 1.23" in the description
const B = `Made Up Platform account summary
Client: Example

Trade date,Settle date,Reference,Description,SEDOL,Unit cost (p),Quantity,Value (£)
05/11/2026,07/11/2026,B123,Made Up Income Trust,MADE001,123.00,100,-123.00
12/11/2026,12/11/2026,,Dividend Made Up Income Trust,MADE001,,,4.56
`;
{
  const L = fresh();
  const f = readFile(L, B, 'statement.csv', 'isa9');
  assert.ok(f.ok); assert.equal(f.hi, 2);
  assert.equal(f.lines[0].kind, 'buy'); assert.equal(f.lines[0].price, 1.23); assert.equal(f.lines[0].sedol, 'MADE001');
  assert.equal(f.lines[1].kind, 'div');
}
{
  const C = `Date,Details,Debit,Credit
01/10/2026,Bought 10 @ 25.50 Made Up Tracker,255.00,
02/10/2026,Cash deposit,,1000.00`;
  const L = fresh();
  const f = readFile(L, C, 'x.csv', 'isa9');
  assert.ok(f.ok);
  assert.equal(f.lines[0].kind, 'buy'); assert.equal(f.lines[0].qty, 10); assert.equal(f.lines[0].price, 25.5); assert.equal(f.lines[0].value, 25500);
  assert.equal(f.lines[1].kind, 'cashIn'); assert.equal(f.lines[1].value, 100000);
}
// 3. headings that can't be worked out: not read, and a saved column choice then reads it
{
  const D = `When,What,Thing,How many,Each,Total
01/09/2026,Buy,Made Up Fund,10,2.00,-20.00`;
  const L = fresh();
  const f = readFile(L, D, 'x.csv', 'isa9');
  assert.ok(!f.ok);
  const f2 = readFile(L, D, 'x.csv', 'isa9', { [f.sig]: { date: 0, type: 1, name: 2, qty: 3, price: 4, amount: 5 } });
  assert.ok(f2.ok); assert.equal(f2.lines[0].kind, 'buy'); assert.equal(f2.lines[0].value, 2000);
}
assert.equal(kindOf('', 'Reinvestment of income'), 'reinvest');
assert.equal(kindOf('Sale', ''), 'sell');
assert.equal(findHeader([['nothing'], ['Date', 'Type', 'Quantity', 'Value']]), 1);
assert.equal(guessColumns(['Trade Date', 'Settle Date', 'Value'])?.date, 0);

// ---------- Is this a refund?
{
  const L = fresh();
  const acc = L.accounts.find((a) => a.type === 'current').id;
  const today = '2026-12-30';
  L.transactions.push(
    { id: 'p1', account: acc, date: '2026-12-01', amount: -4999, payee: 'Made Up Shoes Ltd', category: 'cShoes' },
    { id: 'r1', account: acc, date: '2026-12-20', amount: 4999, payee: 'MADE UP SHOES REFUND', category: null },
    { id: 'r2', account: acc, date: '2026-12-21', amount: 900, payee: 'Nobody I paid', category: null },
    { id: 'p2', account: acc, date: '2026-12-02', amount: -2000, payee: 'Example Cafe', category: null },
    { id: 'r3', account: acc, date: '2026-12-22', amount: 1500, payee: 'Example Cafe', category: null }, // 25% off: not asked
  );
  const A1 = refundAsks(L, today);
  const mine = A1.filter((a) => ['r1', 'r2', 'r3'].includes(a.x.id));
  assert.equal(mine.length, 1); assert.equal(mine[0].pay.id, 'p1');
  apply(L, ...refundLinkOps(L, mine[0].x, mine[0].pay, today));
  assert.equal(L.transactions.find((t) => t.id === 'r1').category, 'cShoes', 'takes the payment\u2019s category');
  assert.ok(refunds(L, today).arrived.some((r) => r.t.id === 'p1' && r.match?.id === 'r1'), 'shows as arrived');
  assert.ok(!refundAsks(L, today).some((a) => a.x.id === 'r1'), 'not asked again once linked');
  // "No": never asked again
  L.transactions.push({ id: 'p3', account: acc, date: '2026-12-03', amount: -1000, payee: 'Made Up Books' }, { id: 'r4', account: acc, date: '2026-12-23', amount: 1000, payee: 'Made Up Books' });
  assert.ok(refundAsks(L, today).some((a) => a.x.id === 'r4'));
  apply(L, { type: 'dismiss', key: 'rfask:r4' });
  assert.ok(!refundAsks(L, today).some((a) => a.x.id === 'r4'));
  // money in that's regular (three or more from the same payee) is left out
  for (const d of ['2026-10-05', '2026-11-05', '2026-12-05']) L.transactions.push({ id: 'w' + d, account: acc, date: d, amount: 2500, payee: 'Made Up Club' });
  L.transactions.push({ id: 'p4', account: acc, date: '2026-12-04', amount: -2500, payee: 'Made Up Club' });
  assert.ok(!refundAsks(L, today).some((a) => a.x.payee === 'Made Up Club'));
}
console.log('TRADES AND REFUND ASKS OK');
