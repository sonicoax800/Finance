// Money coming in on a date: an inheritance, a lump sum, or selling a property. For a property it works
// out capital gains tax for each owner, the mortgage to pay off, and what's left, in today's money.
// Capital gains tax (2026/27): £3,000 tax-free each, then 18% within the unused basic-rate band, 24% above.
// It must be reported and paid within 60 days of completion.
import { toBase, currencyOf, accountById, taxYearOf } from './ledger.js';
import { valueOf } from './invest.js';
import { taxRates } from './tax.js';

export const CGT = { aea: 300000, low: 0.18, high: 0.24, from: 2024 };
export const tyOf = (iso) => taxYearOf(iso);
// who owns a property, and their share
export function owners(L, a) {
  const couple = !!L.settings?.couple?.on;
  if (a?.owner === 'joint') return couple ? [['me', 0.5], ['them', 0.5]] : [['me', 0.5]];
  if (a?.owner === 'partner') return couple ? [['them', 1]] : [];
  return [['me', 1]];
}
// tax on one person's gain, given their taxable income that year (today's money)
export function cgtOn(gain, income, y) {
  const R = taxRates(Math.min(y, 2026));
  const taxable = Math.max(0, gain - CGT.aea);
  const usedBand = Math.max(0, (+income || 0) - R.personalAllowance);
  const left = Math.max(0, R.basicBand - usedBand);
  const at18 = Math.min(taxable, left), at24 = taxable - at18;
  return { gain, taxable, at18, at24, tax: Math.round(at18 * CGT.low + at24 * CGT.high) };
}
// m: { kind: 'sale', property, price, costs, bought, improve, relief, date, run (yearly costs saved) }
// incomes: { me: { [taxYear]: pence }, them: { [taxYear]: pence } }, in today's money
export function saleMath(L, m, today, incomes = {}) {
  const a = accountById(L, m.property);
  const price = Math.round(m.price ?? (a ? toBase(L, valueOf(L, a.id, today), currencyOf(L, a.id)) : 0));
  const costs = Math.round(m.costs || 0);
  const loan = a?.property?.mortgage ? accountById(L, a.property.mortgage) : null;
  const owed = loan ? Math.abs(toBase(L, valueOf(L, loan.id, today), currencyOf(L, loan.id))) : 0;
  const gain = Math.max(0, price - costs - Math.round(m.bought || 0) - Math.round(m.improve || 0) - Math.round(m.relief || 0));
  const y = tyOf(m.date || today);
  const people = owners(L, a);
  const share = people.reduce((t, [, s]) => t + s, 0);
  const each = (yy) => people.map(([who, s]) => ({ who, share: s, ...cgtOn(Math.round(gain * s), incomes[who]?.[yy] ?? incomes[who]?.any ?? 0, yy) }));
  const per = each(y), cgt = per.reduce((t, p) => t + p.tax, 0);
  // completing in the next tax year instead, if the date is in the last three months of this one
  const d = m.date || today, mo = +d.slice(5, 7), dd = +d.slice(8, 10);
  let alt = null;
  if (mo >= 1 && (mo < 4 || (mo === 4 && dd < 6))) {
    const per2 = each(y + 1), cgt2 = per2.reduce((t, p) => t + p.tax, 0);
    alt = { y: y + 1, per: per2, cgt: cgt2, save: cgt - cgt2 };
  }
  const keep = Math.max(0, Math.round((price - costs - owed) * share) - cgt);
  return { a, price, costs, owed, gain, per, cgt, keep, y, alt, share, rent: !!a?.property?.let };
}
// everything coming in, resolved to an amount in today's money on a date
export function moneyInList(L, list, today, incomes) {
  return (list || []).filter((m) => m && m.date).map((m) => {
    if (m.kind === 'sale') { const S = saleMath(L, m, today, incomes); return { ...m, amount: S.keep, sale: S }; }
    return { ...m, amount: Math.round(m.amount || 0) };
  });
}
export const DEFER_RATE = 52 / 9 / 100; // 1% for every 9 weeks: just under 5.8% for each year
