// Worked examples from HMRC and GOV.UK guidance, checked against the app's sums.
import assert from 'node:assert/strict';
import * as L from '../src/ledger.js';
import * as I from '../src/invest.js';
import { estimateTax } from '../src/tax.js';
import { iht, giftsRegister, saBoxes, taperRate } from '../src/taxplan.js';
import { checkFile, repairOps, describeOps } from '../src/filecheck.js';

const eq = (a, b, msg) => assert.equal(Math.round(a), Math.round(b), msg);

// GOV.UK "Tax on savings interest": wages £16,000 leave a £1,570 starting rate for savings (2025-26 bands).
eq(estimateTax(2025, { other: 1600000, savings: 1000000 }).savings.startingRate, 157000, 'starting rate for savings');
// GOV.UK "Tax on dividends": £29,570 wages and £3,000 dividends: £500 allowance, £2,500 at 8.75% = £218.75 (2025-26).
eq(estimateTax(2025, { other: 2957000, dividends: 300000 }).dividends.tax, 21875, 'dividend tax');
// GOV.UK: personal allowance falls £1 for every £2 over £100,000: income of £110,000 leaves £7,570.
eq(estimateTax(2025, { other: 11000000 }).personalAllowance, 757000, 'allowance taper');
eq(estimateTax(2025, { other: 12514000 }).personalAllowance, 0, 'allowance gone at £125,140');
// £60,000 salary: 20% on £37,700 and 40% on £9,730 = £11,432.
eq(estimateTax(2025, { other: 6000000 }).other.tax, 1143200, 'income tax at 60k');
// Capital gains: £3,000 exemption, then 18% inside the basic band and 24% above (2025-26).
eq(estimateTax(2025, { other: 6000000, gains: 1300000 }).gains.tax, 240000, 'CGT higher rate');
eq(estimateTax(2025, { other: 2000000, gains: 1300000 }).gains.tax, 180000, 'CGT basic rate');
console.log('INCOME TAX OK');

// HS284 (2026) Example 2, Mr Schneider: holds 9,500 shares, sells 4,000 for £6,000 on 30 August 2025,
// buys 500 for £850 on 11 September 2025. 500 match the later purchase (loss of £100), 3,500 the pool.
{
  const l = L.emptyLedger(); const op = (o) => L.applyOp(l, o);
  op({ type: 'upsertAccount', account: { id: 'g', name: 'GIA', type: 'investment', opening: 0 } });
  op({ type: 'upsertSecurity', security: { id: 's', name: 'Plc', kind: 'share' } });
  op({ type: 'upsertTxn', txn: { id: 'b0', date: '2010-03-01', account: 'g', amount: -950000, inv: { action: 'buy', security: 's', units: 9500, price: 1 } } });
  op({ type: 'upsertTxn', txn: { id: 's1', date: '2025-08-30', account: 'g', amount: 600000, inv: { action: 'sell', security: 's', units: 4000, price: 1.5 } } });
  op({ type: 'upsertTxn', txn: { id: 'b1', date: '2025-09-11', account: 'g', amount: -85000, inv: { action: 'buy', security: 's', units: 500, price: 1.7 } } });
  const cg = I.cgtReport(l, 2025);
  assert.equal(cg.disposals.length, 1);
  const d = cg.disposals[0];
  // 30-day part: cost £850; pool part: 3,500/9,500 of £9,500 = £3,500
  eq(d.cost, 85000 + 350000, 'Schneider allowable cost');
  eq(d.gain, 600000 - 435000, 'Schneider gain (−£100 on the 500, +£1,750 on the 3,500)');
  assert.ok(d.rules.includes('30-day rule') && d.rules.includes('Pool'));
  // the SA108 boxes
  const sa = saBoxes(l, 2025);
  const cgBoxes = Object.fromEntries(sa.groups.find((g) => g.form === 'SA108').rows.map((r) => [r.box, r.value]));
  assert.equal(cgBoxes['23'], 1); eq(cgBoxes['24'], 600000); eq(cgBoxes['25'], 435000); eq(cgBoxes['26'], 165000);
}
console.log('SHARE MATCHING OK');

// GOV.UK relief at source: you pay £80, the provider claims £20, £100 goes in. SA100 TR 4 box 1 takes the £100.
{
  const l = L.emptyLedger(); const op = (o) => L.applyOp(l, o);
  op({ type: 'upsertAccount', account: { id: 'c', name: 'Cur', type: 'current', opening: 0 } });
  op({ type: 'upsertAccount', account: { id: 'p', name: 'SIPP', type: 'pension', opening: 0, ras: true } });
  op({ type: 'upsertTxn', txn: { id: 't', date: '2025-07-01', account: 'c', amount: -8000, to: 'p' } });
  eq(I.pensionContributions(l, 2025).total, 10000, 'gross contribution');
  eq(saBoxes(l, 2025).groups.find((g) => g.page === 'TR 4').rows[0].value, 10000, 'TR4 box 1');
}
console.log('PENSION RELIEF OK');

// GOV.UK inheritance tax on gifts: a gift that uses up the £325,000 band and leaves £75,000 over it,
// made 3 to 4 years before death, is taxed at 32% (40% less taper relief) = £24,000.
{
  const l = L.emptyLedger();
  const date = '2023-06-01', today = '2026-12-24'; // 3.6 years
  // £406,000 given: £6,000 is covered by this and last year's annual exemptions, £400,000 counts
  l.settings = { estate: { gifts: [{ id: 'g', date, amount: 40600000, kind: 'normal' }] } };
  const reg = giftsRegister(l.settings.estate.gifts, today);
  eq(reg[0].counts, 40000000, 'gift that counts');
  assert.equal(taperRate(3.6), 0.8);
  eq(iht(l, today).single.giftTax, 2400000, 'tax on the gift');
  // small and wedding gifts
  const r2 = giftsRegister([{ id: 'w', date: '2025-05-01', amount: 500000, kind: 'wedding', rel: 'child' }, { id: 'x', date: '2025-06-01', amount: 20000, kind: 'normal', small: true }], today);
  assert.deepEqual(r2.map((r) => r.counts), [0, 0]);
}
// Estate: nil-rate band plus residence band when a home goes to descendants, doubled for a couple.
{
  const l = L.emptyLedger(); const op = (o) => L.applyOp(l, o);
  op({ type: 'upsertAccount', account: { id: 'h', name: 'Home', type: 'property', opening: 0 } });
  op({ type: 'upsertValuation', valuation: { id: 'v', account: 'h', date: '2026-01-01', value: 60000000 } });
  const r = iht(l, '2026-12-24');
  eq(r.single.tax, Math.round((60000000 - 32500000 - 17500000) * 0.4), 'single estate');
  eq(iht(l, '2026-12-24', { couple: true, partnerEstate: 20000000 }).couple.tax, 0, 'couple: £800,000 under £1m of bands');
}
console.log('INHERITANCE TAX OK');

// File check: broken amounts stop a save; dead links are repairable.
{
  const l = L.emptyLedger(); const op = (o) => L.applyOp(l, o);
  op({ type: 'upsertAccount', account: { id: 'c', name: 'Cur', type: 'current', opening: 0 } });
  op({ type: 'upsertTxn', txn: { id: 't1', date: '2026-01-01', account: 'c', amount: -100, category: 'gone' } });
  op({ type: 'upsertTxn', txn: { id: 't2', date: '2026-01-02', account: 'nowhere', amount: -100 } });
  let c = checkFile(l);
  assert.ok(c.ok); assert.equal(c.warn.length, 2);
  for (const o of repairOps(l)) L.applyOp(l, o);
  c = checkFile(l); assert.ok(c.ok && !c.warn.length, 'repaired');
  l.transactions[0].amount = 1.5;
  assert.ok(!checkFile(l).ok, 'fractional pence stops the save');
  assert.match(describeOps([{ type: 'upsertTxn', txn: { payee: 'Tesco', amount: -1234, date: '2026-01-01' } }]), /Tesco £12.34 on 1 Jan 2026/);
}
console.log('FILE CHECK OK');
