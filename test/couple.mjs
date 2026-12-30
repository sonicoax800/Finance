// Couples, one-off costs, the flow picture and fund look-through (made-up demo data)
import assert from 'node:assert/strict';
import { demoLedger } from '../src/demo.js';
import { targetPlan, oneOffList } from '../src/target.js';
import { household, survivor, partnerView, partnerAssets } from '../src/couple.js';
import { pensionAccounts } from '../src/pension.js';
import { flowLast12, flowPlanYear } from '../src/flow.js';
import { lookThrough, parseHoldings, yearlyReturns, benchReturn } from '../src/funds.js';
import { taxYearReport } from '../src/ledger.js';
const today = '2026-12-30';
// one-off costs
const dates = oneOffList([{ id: 'c', name: 'Car', amount: 100, date: '2030-04-01', every: 7 }], '2027-01-01', '2050-01-01').map((x) => x.date);
assert.deepEqual(dates, ['2030-04-01', '2037-04-01', '2044-04-01']);
assert.deepEqual(oneOffList([{ id: 'k', name: 'K', amount: 100, date: '2026-01-01' }], '2027-01-01', '2050-01-01'), []); // before the plan
{
  const L = demoLedger(), dob = L.settings.dob;
  const T0 = targetPlan(L, today, dob, {});
  const when = T0.rows[3].from;
  const T1 = targetPlan(L, today, dob, { oneOffs: [{ id: 'k', name: 'Kitchen', amount: 1800000, date: when }] });
  const r = T1.rows[3];
  assert.ok(r.oneOff >= 1800000); // rises with prices to the date
  assert.equal(r.target - r.oneOff, T0.rows[3].target);
  assert.ok(T1.leftReal <= T0.leftReal);
}
// couples: off changes nothing; on splits the accounts
{
  const L = demoLedger(), dob = L.settings.dob;
  const before = targetPlan(L, today, dob, {});
  L.accounts.push({ id: 'sam', name: 'Aviva pot', type: 'pension', opening: 0, taxFree: true, owner: 'partner', pension: { kind: 'dc', status: 'deferred' } });
  L.valuations = [...(L.valuations || []), { id: 'vs', account: 'sam', date: '2026-12-01', value: 12000000 }];
  const isaAcct = L.accounts.find((a) => a.type === 'isa');
  L.settings.couple = { on: false, name: 'Sam', dob: '1968-03-14', monthly: 120000 };
  assert.ok(pensionAccounts(L).some((a) => a.id === 'sam')); // off: owner ignored
  L.settings.couple.on = true;
  assert.ok(!pensionAccounts(L).some((a) => a.id === 'sam'));
  assert.ok(pensionAccounts(L, { partner: true }).some((a) => a.id === 'sam'));
  const mine = targetPlan(L, today, dob, {});
  assert.equal(mine.rows[0].net, before.rows[0].net); // your plan doesn't use their pot
  const P = partnerView(L);
  assert.deepEqual(P.accounts.map((a) => a.id), ['sam']);
  assert.equal(P.settings.dob, '1968-03-14');
  const H = household(L, today, dob);
  assert.ok(H.years.length && H.years.every((x) => x.total === x.me + x.them));
  assert.ok(H.years.some((x) => x.them > 0));
  const S = survivor(L, today, dob, H, 'me', 85);
  assert.ok(S && S.after === S.own + S.spouseDb + S.passed);
  // joint and partner accounts for tax and inheritance
  isaAcct.owner = 'partner';
  const yr = taxYearReport(L, 2026);
  assert.ok(!yr.accounts.some((r) => r.account.id === isaAcct.id));
  assert.ok(partnerAssets(L, today).total > 0);
}
// flow picture adds up
{
  const L = demoLedger();
  const F = flowLast12(L, today);
  const tin = F.ins.reduce((t, x) => t + x.value, 0), tout = F.outs.reduce((t, x) => t + x.value, 0);
  assert.equal(tin, tout);
  const T = targetPlan(L, today, L.settings.dob, {});
  const G = flowPlanYear(T, T.rows[2]);
  const gi = G.ins.reduce((t, x) => t + x.value, 0), go = G.outs.reduce((t, x) => t + x.value, 0);
  assert.ok(Math.abs(gi - go) <= 2000, `${gi} ${go}`);
}
// look-through and index
{
  assert.deepEqual(parseHoldings('Apple 4.2%\nUnilever, 3.1\nnot a line'), [{ name: 'Apple', pct: 4.2 }, { name: 'Unilever', pct: 3.1 }]);
  const L = demoLedger();
  const fund = L.securities.find((s) => s.kind !== 'share');
  fund.look = { holdings: [{ name: 'Apple Inc', pct: 5 }], regions: { UK: 50, 'North America': 50 }, sectors: { Technology: 100 } };
  const X = lookThrough(L, today);
  assert.ok(X.companies.some((c) => c.name === 'Apple Inc'));
  assert.ok(X.regions.some((r) => r.name === 'North America'));
  assert.ok(Math.abs(X.regions.reduce((t, r) => t + r.pct, 0) - 100) < 0.01);
  assert.equal(benchReturn('allshare', 2022, L), 0.0034);
  assert.equal(benchReturn('cash', 2023, L), 0.0468);
  assert.ok(yearlyReturns(L, today).length > 0);
}
console.log('COUPLES, COSTS, FLOW, FUNDS OK');
