import fs from 'fs';
import assert from 'node:assert/strict';
import { parseStatementText } from '../src/statement.js';
import { parseCardSummary } from '../src/statement.js';
const today = '2026-12-22';
const a = parseStatementText(`Date Description Paid out Paid in Balance
01 Dec 2026 BALANCE BROUGHT FORWARD 1,000.00
02 Dec 2026 TESCO STORES 2231 23.45 976.55
03 Dec 2026 SALARY ACME LTD 2,500.00 3,476.55
DIRECT DEBIT OCTOPUS 145.00 3,331.55
05 Dec 2026 CARD PAYMENT TO
AMAZON MARKETPLACE 12.99 3,318.56`, today);
console.log(a);
assert.equal(a.length, 4);
assert.deepEqual(a.map((x) => x.amount), [-2345, 250000, -14500, -1299]);
assert.equal(a[2].date, '2026-12-03');
assert.ok(a[3].payee.includes('AMAZON'));
// newest first, no year, CR/DR markers
const b = parseStatementText(`21 Dec Pret A Manger -4.50
20 Dec Refund from ASOS +29.99
19 Dec Netflix 10.99 DR
15 Jan Gym 30.00`, today);
console.log(b);
assert.deepEqual(b.map((x) => x.amount), [-450, 2999, -1099, -3000]);
assert.equal(b[3].date, '2026-01-15');
// UK numeric dates, newest first with balances
const c = parseStatementText(`22/12/2026 Coffee shop 3.20 496.80
21/12/2026 Transfer from savings 200.00 500.00
20/12/2026 Shell 50.00 300.00`, today);
console.log(c);
assert.deepEqual(c.map((x) => x.amount), [-320, 20000, -5000]);
console.log('STATEMENT OK');
{
const d = parseStatementText(`Date Description Amount Balance
21Dec 2026 CARD PAYMENT TESCO STORES ~~ -23.45 1,234.56
20 Dec 2026 BOOTS THE CHEMIST -12.80 1,258.01
15Dec 2026 REFUND AMAZON +19.99 1,415.81`, '2026-12-22');
assert.equal(d.length, 3); assert.equal(d[0].payee, 'CARD PAYMENT TESCO STORES'); assert.equal(d[2].date, '2026-12-15');
console.log('OCR TEXT OK');
}
import { parseReceipt } from '../src/statement.js';
const rc = parseReceipt(`TESCO
Superstore Bristol
VAT No 220 4302 31
MILK 1.45
BREAD 1.10
SUBTOTAL 23.40
TOTAL £23.45
VISA CONTACTLESS 23.45
21/12/2026 14:32
Thank you`, '2026-12-24');
if (rc.shop !== 'Tesco' || rc.total !== 2345 || rc.date !== '2026-12-21') throw new Error('receipt ' + JSON.stringify(rc));
console.log('RECEIPT OK');
{
// Banking-app screenshot (made-up data): each date heading shows that day's closing balance, greyed
const fd = parseStatementText(`< Main Account ooo
11-22-33 12345678 £2,150.00
Arranged overdraft Available
£500 £2,150.00
Upcoming transactions @
Pet Insure -£30.47
No pending card authorisations @
Thu 24 Dec £2,150.00
Sam Example -£100.00
Gift
Jo Sample -£50.00
Gift
Wed 23 Dec £2,300.00
Card Co 1234 -£745.20
4444******01
Lottery Ltd +£5.20
Sat 19 Dec £3,040.00
Pat Test +£40.00
From Pat
Fri 18 Dec £3,000.00
Pat Test +£120.00
For Kim
e @ lobo @) =
Balances Payments Insights Help More`, '2026-12-26');
assert.deepEqual(fd.map((x) => x.amount), [-10000, -5000, -74520, 520, 4000, 12000]);
assert.equal(fd[5].payee, 'Pat Test For Kim');
// the same without signs: the balances settle in or out
const fd2 = parseStatementText(`Thu 24 Dec £2,150.00
Sam Example £100.00
Jo Sample £50.00
Wed 23 Dec £2,300.00
Card Co £745.20
Lottery Ltd £5.20
Sat 19 Dec £3,040.00`, '2026-12-26');
assert.deepEqual(fd2.map((x) => x.amount), [-10000, -5000, -74520, 520]);
// an amount beside a date that doesn't add up stays as a line to review
const nb = parseStatementText(`24 Dec 2026 £50.00
23 Dec 2026 £20.00
Coffee £3.00`, '2026-12-26');
assert.equal(nb.length, 3);
console.log('DAY BALANCES OK');
}
{
// Credit card statement read from a PDF (made-up data, Amex layout): only the transaction table,
// the process date dropped, CR under an amount is money in, the summary read from page 1
const text = fs.readFileSync(new URL('./fixtures/card_statement.txt', import.meta.url), 'utf8');
const sum = parseCardSummary(text);
assert.deepEqual([sum.previous, sum.credits, sum.debits, sum.closing, sum.minimum, sum.due, sum.to], [50000, 51000, 50000, 49000, 2500, '2026-12-23', '2026-11-28']);
const card = parseStatementText(text, sum.to);
assert.deepEqual(card.map((x) => [x.date, x.amount]), [['2026-11-22', 50000], ['2026-10-31', -12050], ['2026-11-03', -4525], ['2026-11-13', 1000], ['2026-11-16', -30000], ['2026-11-25', -3425]]);
assert.equal(card[1].payee, 'CORNER GROCER EXAMPLETOWN');
assert.equal(card[2].payee, 'PAYPAL STREAMCO 0123456789');
// an amount on the line below its description still joins it
const below = parseStatementText(`Transaction Date Process Date Transaction Details Amount £
Nov 1 Nov 1 PAYPAL *SHOP 0800
15.00
Nov 2 Nov 3 SHOP TWO 20.00
CR
Total new spend 5.00
Spend on your Card 6.54`, '2026-11-28');
assert.deepEqual(below.map((x) => [x.payee, x.amount]), [['PAYPAL SHOP 0800', -1500], ['SHOP TWO', 2000]]);
assert.equal(parseCardSummary('Date 10/12/26\nSome text 12.00'), null);
console.log('CARD STATEMENT OK');
}

// a credit card file with spending printed as positive is spotted, one printed properly isn't
{
  const { cardSignsBackwards } = await import('../src/bankimport.js');
  const back = [{ payee: 'TESCO', amount: 4520 }, { payee: 'AMAZON', amount: 1999 }, { payee: 'PAYMENT RECEIVED - THANK YOU', amount: -50000 }];
  const right = back.map((x) => ({ ...x, amount: -x.amount }));
  if (!cardSignsBackwards(back) || cardSignsBackwards(right)) throw new Error('card signs');
  if (!cardSignsBackwards([{ payee: 'A', amount: 100 }, { payee: 'B', amount: 200 }, { payee: 'C', amount: 300 }, { payee: 'D', amount: 400 }, { payee: 'E', amount: 500 }])) throw new Error('card signs, no payment');
  console.log('CARD SIGNS OK');
}
