// Pay records: a big PDF's pages sorted into payslips, P60s and P11Ds, each named for its own PDF
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { pageKind, payDate, docYear, groupPages, fileNameFor, byTaxYear, payDocs } from '../src/payslip.js';
const here = new URL('.', import.meta.url).pathname;
const slip = readFileSync(here + 'fixtures/payslips.txt', 'utf8'), p60 = readFileSync(here + 'fixtures/p60.txt', 'utf8'), p11d = readFileSync(here + 'fixtures/p11d.txt', 'utf8');
assert.equal(pageKind(slip), 'payslip'); assert.equal(pageKind(p60), 'p60'); assert.equal(pageKind(p11d), 'p11d');
assert.equal(payDate(slip), '2026-11-28');
assert.equal(docYear(p60), 2025); assert.equal(docYear(p11d), 2025);
// a two-page payslip stays together; each is named by pay date or tax year
const page = (d) => slip.replace('28/11/2026', d);
const docs = groupPages([page('28/10/2026'), page('28/11/2026'), 'Payslip continued  Pay Date: 28/11/2026\nMessages', p60, p11d]);
assert.deepEqual(docs.map((d) => [d.kind, d.pages]), [['payslip', [0]], ['payslip', [1, 2]], ['p60', [3]], ['p11d', [4]]]);
assert.deepEqual(docs.map(fileNameFor), ['Payslip 2026-10-28.pdf', 'Payslip 2026-11-28.pdf', 'P60 2025-26.pdf', 'P11D 2025-26.pdf']);
// listed by tax year: P60 and P11D first, then payslips newest first
const Y = byTaxYear(docs.map((d, i) => ({ ...d, id: String(i) })));
assert.deepEqual(Y.map((r) => r.label), ['2026/27', '2025/26']);
assert.deepEqual(Y[0].docs.map((d) => d.date), ['2026-11-28', '2026-10-28']);
assert.deepEqual(Y[1].docs.map((d) => d.kind), ['p60', 'p11d']);
// records from the earlier version are still listed
assert.equal(payDocs({ settings: { pay: { slips: [{ id: 'a', date: '2026-01-28', file: { path: 'x' } }] } } }).length, 1);
// P45s: kept together across their parts, named and filed by the leaving date
import('../src/payslip.js').then(({ pageKind: pk, leavingDate, groupPages: gp, fileNameFor: fn, byTaxYear: by }) => {
  const part = (n, date) => `P45 Part ${n}\nDetails of employee leaving work\nCopy for employee\n1 Employer PAYE reference 123/AB456\n2 Employee's National Insurance number\n4 Leaving date DD MM YYYY ${date}\n7 Total pay to date £ 41,250.00\nTotal tax to date £ 6,120.40`;
  assert.equal(pk(part('1A', '3 1 0 1 2 0 2 7')), 'p45');
  assert.equal(leavingDate(part('1A', '3 1 0 1 2 0 2 7')), '2027-01-31');
  assert.equal(leavingDate(part('1A', '3   1   0   1   2   0   2   7')), '2027-01-31');
  assert.equal(leavingDate(part('1A', '31 01 2027')), '2027-01-31');
  assert.equal(leavingDate(part('1A', '31/01/2027')), '2027-01-31');
  assert.equal(leavingDate('P45 Details of employee leaving work\nLeaving date 5 April 2027'), '2027-04-05');
  const d2 = gp([part('1A', '31 01 2027'), part('2', '31 01 2027'), part('3', '31 01 2027'), p60]);
  assert.deepEqual(d2.map((d) => [d.kind, d.pages]), [['p45', [0, 1, 2]], ['p60', [3]]]);
  assert.equal(fn(d2[0]), 'P45 2027-01-31.pdf');
  // filed in the tax year it was issued: 31 January 2027 is in 2026/27, beside that year's P60 and payslips
  const Y2 = by([{ id: 'a', kind: 'p45', date: '2027-01-31' }, { id: 'b', kind: 'payslip', date: '2027-01-28' }, { id: 'c', kind: 'p60', ty: 2026, date: '2027-04-05' }]);
  assert.equal(Y2[0].label, '2026/27'); assert.deepEqual(Y2[0].docs.map((d) => d.kind), ['p60', 'p45', 'payslip']);
  // a payslip that mentions a P45 is still a payslip
  assert.equal(pk('Payslip\nPay Date 28/01/2027\nNet pay 2,400.00\nYour P45 will follow'), 'payslip');
  console.log('PAY RECORDS OK');
});
