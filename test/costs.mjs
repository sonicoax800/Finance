// Cost plan: a year's costs from the last 12 months, and the projection to age 90
import assert from 'node:assert/strict';
import { emptyLedger } from '../src/ledger.js';
import { costLines, costProjection } from '../src/plan.js';
const L = emptyLedger();
L.accounts.push({ id: 'fd', name: 'First Direct', type: 'current', currency: 'GBP' }, { id: 'sv', name: 'Saver', type: 'savings', currency: 'GBP' },
  { id: 'ax', name: 'Amex', type: 'credit', institution: 'American Express', currency: 'GBP' }, { id: 'bb', name: 'Spain account', institution: 'BBVA', type: 'current', currency: 'GBP' });
let n = 0;
const t = (date, account, amount, payee, to) => L.transactions.push({ id: 't' + n++, date, account, amount, payee, to: to || null });
const today = '2026-12-27';
// monthly for only 4 months: £500 a month = £6,000 a year
for (const m of ['09', '10', '11', '12']) t(`2026-${m}-05`, 'fd', -50000, 'New Gym Ltd');
// council tax 10 months: average x 12
for (let m = 1; m <= 10; m++) t(`2026-${String(m).padStart(2, '0')}-01`, 'fd', -20000, 'WILTSHIRE COUNCIL');
// once a year
t('2026-06-10', 'fd', -60000, 'Car insurance');
// card: paid by a plain payment named after it, and by a transfer; its own spending isn't counted
for (let m = 1; m <= 12; m++) t(`2026-${String(m).padStart(2, '0')}-23`, 'fd', -100000, `American Exp 3773`);
t('2026-12-02', 'ax', -5000, 'Tesco');
// BBVA: transfers in, one line
for (let m = 1; m <= 12; m++) t(`2026-${String(m).padStart(2, '0')}-15`, 'fd', -30000, 'To Spain', 'bb');
t('2026-12-20', 'bb', -2000, 'Mercadona');
// between your own accounts, salary, a refund, and last year: none of these are costs
t('2026-05-01', 'fd', -100000, 'To saver', 'sv');
t('2026-05-28', 'fd', 300000, 'Employer');
t('2026-06-20', 'fd', 10000, 'Car insurance');
t('2025-12-20', 'fd', -99900, 'Old thing');
const lines = costLines(L, today);
const by = (name) => lines.find((x) => x.name.includes(name));
assert.equal(by('Gym').annual, 600000); assert.equal(by('Gym').monthly, true); assert.equal(by('Gym').rate, 3);
assert.equal(by('WILTSHIRE').annual, 240000); assert.equal(by('WILTSHIRE').rate, 5);
assert.equal(by('Car insurance').annual, 50000); assert.equal(by('Car insurance').monthly, false);
assert.equal(by('Amex').annual, 1200000); assert.equal(by('Amex').rate, 5); assert.equal(by('Amex').kind, 'account');
assert.equal(by('Spain').annual, 360000); assert.equal(by('Spain').rate, 3);
assert.equal(lines.length, 5, lines.map((x) => x.name).join(', '));
// choices kept in the file: a line left out, a different increase
const mine = costLines(L, today, { lines: { [by('Car insurance').key]: { off: true }, [by('Gym').key]: { rate: 10 } } });
assert.equal(mine.find((x) => x.name.includes('Car')).off, true);
const rows = costProjection(mine, '1966-03-01', today);
assert.equal(rows[0].age, 60); assert.equal(rows[rows.length - 1].age, 90); assert.equal(rows.length, 31);
assert.equal(rows[0].annual, 600000 + 240000 + 1200000 + 360000);
assert.equal(rows[1].annual, Math.round(600000 * 1.1 + 240000 * 1.05 + 1200000 * 1.05 + 360000 * 1.03));
assert.equal(rows[0].monthly, Math.round(rows[0].annual / 12));
const own = costLines(L, today, { lines: { [by('Gym').key]: { amount: 420000 } } }).find((x) => x.name.includes('Gym'));
assert.equal(own.annual, 420000); assert.equal(own.calc, 600000); assert.equal(own.edited, true);
console.log('COST PLAN OK');
