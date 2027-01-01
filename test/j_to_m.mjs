// If you sold, fund holdings files, change history, renewals (made-up data)
import assert from 'node:assert/strict';
import { demoLedger } from '../src/demo.js';
import { applyOp } from '../src/ledger.js';
import { sellPreview } from '../src/sellwhatif.js';
import { readHoldings, regionOfCountry } from '../src/holdingsfile.js';
import { parseCSV } from '../src/bankimport.js';
import { touched, snapshot, entries, historyOf, undoChange, deletedTxns } from '../src/history.js';
import { renewalsList, costOf, addMonths } from '../src/renewals.js';

// ---------- J
{
  const L = demoLedger();
  L.accounts.push({ id: 'gia', name: 'Dealing', type: 'investment', opening: 0 }, { id: 'isa', name: 'Test ISA', type: 'isa', opening: 0 });
  L.securities.push({ id: 'sx', name: 'Made Up World', ticker: 'MUW' });
  L.transactions = L.transactions.filter((t) => !(t.inv && t.inv.action === 'sell')); // no other gains this year
  L.transactions.push({ id: 'b1', account: 'gia', date: '2024-05-01', amount: -9600000, inv: { action: 'buy', security: 'sx', units: 1200, price: 80 } },
    { id: 'b2', account: 'isa', date: '2024-05-01', amount: -800000, inv: { action: 'buy', security: 'sx', units: 100, price: 80 } });
  L.prices.push({ security: 'sx', date: '2026-12-30', price: 100 });
  L.settings.taxBand = 'higher'; L.settings.income = {};
  const r = sellPreview(L, { account: 'gia', security: 'sx', units: 250, date: '2027-01-01' });
  assert.equal(r.proceeds, 2500000); assert.equal(r.cost, 2000000); assert.equal(r.gain, 500000);
  assert.equal(r.aeaLeft, 300000);
  assert.equal(r.tax, Math.round(200000 * 0.24));
  assert.equal(r.freeUnits, 150, '£3,000 of gains at £20 a unit');
  assert.ok(r.split && r.split.now === 150 && r.split.later === 100 && r.split.tax === 0 && r.split.saving === r.tax);
  assert.equal(r.due, '2028-01-31');
  // basic rate from income
  L.settings.income = { 2026: 2000000 };
  assert.equal(sellPreview(L, { account: 'gia', security: 'sx', units: 250, date: '2027-01-01' }).tax, Math.round(200000 * 0.18));
  // tax-free account
  assert.ok(sellPreview(L, { account: 'isa', security: 'sx', units: 50, date: '2027-01-01' }).taxFree);
  // can't sell more than held
  assert.equal(sellPreview(L, { account: 'gia', security: 'sx', units: 99999, date: '2027-01-01' }).units, 1200);
  // the preview doesn't change the ledger
  assert.ok(!L.transactions.some((t) => t.id === '__whatif'));
}
// ---------- K
{
  const csv = `Made Up UK ETF\nFund Holdings as of,"Oct 01, 2026"\n\nTicker,Name,Sector,Asset Class,Market Value,Weight (%),Location\n"AAA","EXAMPLE BANK","Financials","Equity","1","60.00","United Kingdom"\n"BBB","SAMPLE TECH","Information Technology","Equity","1","39.00","United States"\n"GBP","GBP CASH","Cash and/or Derivatives","Cash","1","1.00","United Kingdom"`;
  const r = readHoldings(parseCSV(csv));
  assert.ok(r.ok); assert.equal(r.look.date, '2026-10-01'); assert.equal(r.look.holdings.length, 2);
  assert.deepEqual(r.look.regions, { UK: 60, 'North America': 39 });
  assert.equal(r.look.sectors['Information Technology'], 39);
  const x = readHoldings([['As at 31 Oct 2026'], ['Holding name', '% of market value', 'Sector', 'Region'], ['Made Up Pharma PLC', '7.5%', 'Health Care', 'GB']]);
  assert.ok(x.ok && x.look.date === '2026-10-31' && x.look.regions.UK === 7.5);
  const frac = readHoldings([['Name', 'Weight'], ['A', 0.6], ['B', 0.4]]);
  assert.equal(frac.look.holdings[0].pct, 60, 'fractions turned into %');
  assert.ok(!readHoldings([['Date', 'Amount'], ['1/1/2026', '5']]).ok);
  assert.equal(regionOfCountry('Japan'), 'Japan'); assert.equal(regionOfCountry('Taiwan'), 'Emerging markets');
}
// ---------- L
{
  const L = demoLedger();
  const t = L.transactions.find((x) => !x.inv && x.amount < 0);
  const run = (...ops) => { const list = touched(ops); const b = snapshot(L, list); for (const o of ops) applyOp(L, o); const es = entries(b, snapshot(L, list), { at: '2027-01-01T10:00:00Z', dev: 'Test' }); if (es.length) applyOp(L, { type: 'history', entries: es }); };
  run({ type: 'upsertTxn', txn: { ...t, amount: t.amount - 500, memo: 'changed' } });
  const H = historyOf(L, 't', t.id);
  assert.equal(H.length, 1); assert.equal(H[0].op, 'change');
  assert.deepEqual(H[0].d.amount, [t.amount, t.amount - 500]);
  const cur = L.transactions.find((x) => x.id === t.id);
  run({ type: 'upsertTxn', txn: undoChange(cur, H[0]) });
  const back = L.transactions.find((x) => x.id === t.id);
  assert.equal(back.amount, t.amount); assert.equal(back.memo, t.memo);
  run({ type: 'deleteTxn', id: t.id });
  const D = deletedTxns(L);
  assert.equal(D[0].id, t.id); assert.equal(D[0].b.amount, t.amount);
  run({ type: 'upsertTxn', txn: D[0].b });
  assert.ok(L.transactions.some((x) => x.id === t.id)); assert.equal(deletedTxns(L).length, 0);
  // a big import adds no entries
  const before = (L.history || []).length;
  run(...Array.from({ length: 30 }, (_, i) => ({ type: 'upsertTxn', txn: { id: 'imp' + i, account: t.account, date: '2026-12-01', amount: -100, payee: 'x' } })));
  assert.equal(L.history.length, before);
}
// ---------- M
{
  const L = demoLedger();
  const today = '2027-01-01';
  const acc = L.accounts.find((a) => a.type === 'current').id;
  L.transactions.push({ id: 'c1', account: acc, date: '2025-02-10', amount: -54000, payee: 'Made Up Insure Ltd' }, { id: 'c2', account: acc, date: '2026-02-12', amount: -61200, payee: 'MADE UP INSURE' });
  for (let m = 0; m < 14; m++) L.transactions.push({ id: 'bb' + m, account: acc, date: addMonths('2025-11-05', m), amount: m < 12 ? -3000 : -3600, payee: 'Example Broadband' });
  L.settings.renewals = [{ id: 'r1', name: 'Car insurance', provider: 'Made Up Insure', renew: '2027-02-14', every: 12 }, { id: 'r2', name: 'Broadband', provider: 'Example Broadband', renew: '2027-03-03', every: 0 }];
  L.settings.docs = [{ id: 'd1', name: 'Home policy', renew: '2027-06-20', group: 'Insurance' }];
  const R = renewalsList(L, today);
  const car = R.find((r) => r.key === 'r:r1');
  assert.equal(car.c.cost, 61200); assert.equal(car.c.prev, 54000); assert.equal(car.c.per, 'year'); assert.equal(car.days, 44);
  const bb = R.find((r) => r.key === 'r:r2');
  assert.equal(bb.c.per, 'month'); assert.equal(bb.c.cost, 3600); assert.equal(bb.c.prev, 3000);
  assert.ok(R.some((r) => r.key === 'd:d1'));
  assert.equal(R.filter((r) => r.kind !== 'account')[0].key, 'r:r1', 'soonest first');
  assert.equal(addMonths('2027-01-31', 1), '2027-02-28');
  assert.equal(costOf(L, { name: 'Nothing like it' }, today), null);
}
console.log('J TO M OK');
