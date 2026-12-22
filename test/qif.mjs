import assert from 'node:assert/strict';
import { parseQIF, buildQifImport, qifDate } from '../src/qif.js';
import * as L from '../src/ledger.js';
import { valueOf, holdings } from '../src/invest.js';
assert.equal(qifDate("25/12'03"), '2003-12-25');
assert.equal(qifDate("1/2/2004"), '2004-02-01');
const qif = `!Option:AutoSwitch
!Account
NCurrent
TBank
^
NISA
TInvst
^
!Clear:AutoSwitch
!Account
NCurrent
TBank
^
!Type:Bank
D01/01'20
T1,000.00
POpening Balance
L[Current]
^
D15/01'20
T-500.00
PTransfer to ISA
L[ISA]
^
D20/01'20
T-120.50
PTesco
LGroceries:Food
CX
^
D25/01'20
T-80.00
PSplit shop
SGroceries
$-50.00
SHousehold
$-30.00
EBulbs
^
!Account
NISA
TInvst
^
!Type:Invst
D15/01'20
NXIn
T500.00
L[Current]
^
D30/01'20
NDiv
YVanguard FTSE
T12.34
^
D31/01'20
NBuy
YVanguard FTSE
I4.00
Q100
T400.00
^
`;
const p = parseQIF(qif);
assert.equal(p.accounts.length, 2);
const led = L.emptyLedger();
const plan = { Current: { target: 'new', type: 'current' }, ISA: { target: 'new', type: 'isa' } };
const cats = [];
const r = buildQifImport(p, plan, led, { uid: L.uid, categoryLookup: (n) => { let c = cats.find((x) => x.name === n); if (!c) { c = { id: L.uid('c'), name: n }; cats.push(c); } return c.id; } });
console.log(r.summary);
assert.equal(r.newAccounts[0].opening, 100000);
assert.equal(r.transactions.filter((t) => t.to).length, 1);
L.applyOp(led, { type: 'importBatch', accounts: r.newAccounts, categories: cats, transactions: r.transactions });
assert.equal(L.balanceOf(led, r.newAccounts[0].id), 100000 - 50000 - 12050 - 8000);
assert.equal(valueOf(led, r.newAccounts[1].id), 50000 + 1234);
assert.equal(holdings(led, r.newAccounts[1].id)[0].units, 100);
L.applyOp(led, { type: 'upsertSecurity', security: r.securities[0] });
console.log(cats.map((c) => c.name));
console.log('QIF OK');
{
const { exportQIF, toWindows1252 } = await import('../src/qif.js');
const out = exportQIF(led);
console.log(out.text.split('\r\n').slice(0, 30).join('|'));
// round trip
const back = parseQIF(new TextDecoder('windows-1252').decode(toWindows1252(out.text)));
const led2 = L.emptyLedger(); const cats2 = [];
const plan2 = Object.fromEntries(back.accounts.map((a) => [a.name, { target: 'new', type: a.type }]));
const r2 = buildQifImport(back, plan2, led2, { uid: L.uid, categoryLookup: (n) => { let c = cats2.find((x) => x.name === n); if (!c) { c = { id: L.uid('c'), name: n }; cats2.push(c); } return c.id; } });
L.applyOp(led2, { type: 'importBatch', accounts: r2.newAccounts, categories: cats2, transactions: r2.transactions });
for (const s of r2.securities) L.applyOp(led2, { type: 'upsertSecurity', security: s });
for (const a of led.accounts) { const b = led2.accounts.find((x) => x.name === a.name); assert.equal(valueOf(led2, b.id), valueOf(led, a.id), a.name); }
assert.equal(led2.transactions.length, led.transactions.length);
assert.equal(toWindows1252('£€’')[0], 0xa3);
console.log('QIF EXPORT ROUNDTRIP OK');
}
