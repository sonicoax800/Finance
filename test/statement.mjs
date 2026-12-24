import assert from 'node:assert/strict';
import { parseStatementText } from '../src/statement.js';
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
