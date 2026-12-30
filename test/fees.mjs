// Charges, spread, ways of taking your money, refunds
import assert from 'node:assert/strict';
import { demoLedger } from '../src/demo.js';
import { chargesReport, spreadChecks, refunds, bankGroup } from '../src/fees.js';
import { targetPlan } from '../src/target.js';
import { waysCompare } from '../src/odds.js';
const today = '2026-12-30';
const L = demoLedger(), dob = L.settings.dob;
const C = chargesReport(L, today, dob);
assert.ok(C.rows.length && C.year > 0 && C.plan > C.year);
assert.equal(C.year, C.rows.reduce((t, r) => t + r.year, 0));
const sipp = L.accounts.find((a) => a.name === 'SIPP');
sipp.pension.charge = 1.2;
const C2 = chargesReport(L, today, dob);
assert.ok(C2.plan > C.plan && C2.worst?.id === sipp.id && C2.planLow < C2.plan);
// a lower charge leaves more
{ const A = targetPlan(L, today, dob, { chargeOver: { [sipp.id]: 0.2 } }), B = targetPlan(L, today, dob, {});
  assert.ok(A.charges < B.charges && A.rows.reduce((t, r) => t + r.net, 0) >= B.rows.reduce((t, r) => t + r.net, 0)); }
// banking groups
assert.equal(bankGroup({ institution: 'Halifax' }), 'Lloyds Banking Group');
assert.equal(bankGroup({ name: 'first direct savings' }), 'HSBC UK');
assert.equal(bankGroup({ institution: 'Nationwide' }), 'Nationwide');
L.accounts.push({ id: 'h1', name: 'Halifax saver', type: 'savings', institution: 'Halifax', opening: 9000000 }, { id: 'l1', name: 'Lloyds saver', type: 'savings', institution: 'Lloyds', opening: 4000000 });
const S = spreadChecks(L, today);
const cash = S.find((x) => x.id === 'cash:Lloyds Banking Group');
assert.ok(cash && cash.level === 'high' && /£10,000 isn't/.test(cash.body), cash?.body);
// ways of taking your money: a % of your pots can't run short
const T = targetPlan(L, today, dob, { draw: { kind: 'pct', pct: 4 } });
assert.ok(T.rows.every((r) => r.want != null));
const W = waysCompare(L, today, dob, { runs: 60 });
assert.deepEqual(W.ways.map((w) => w.key), ['target', 'guard', 'pct', 'years']);
assert.ok(W.ways.every((w) => w.pct >= 0 && w.typ > 0));
// refunds
const t = L.transactions.find((x) => x.amount < 0 && !x.to && !x.inv);
t.refund = { amount: -t.amount, at: '2026-12-01', by: '2026-12-20' };
let R = refunds(L, today);
assert.equal(R.waiting.length, 1); assert.equal(R.late.length, 1);
L.transactions.push({ id: 'in1', date: '2026-12-28', account: t.account, amount: Math.round(-t.amount * 0.95), payee: t.payee, memo: '', category: null, to: null });
R = refunds(L, today);
assert.equal(R.waiting.length, 0); assert.equal(R.arrived[0].match.id, 'in1');
console.log('CHARGES, SPREAD, WAYS, REFUNDS OK');
