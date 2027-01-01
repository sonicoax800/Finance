// "If you sold": the capital gains tax on selling some of a holding, before you do it. Uses the same HMRC
// matching as the tax report (same day, 30 days, then the pool), by adding the sale to a copy of the ledger.
import { accountById, isTaxFree, taxYearOf, taxYearRange } from './ledger.js';
import { cgtReport, holdings, priceOn } from './invest.js';
import { estimateTax, taxRates } from './tax.js';

const addDay = (iso, n) => new Date(Date.parse(iso) + n * 86400000).toISOString().slice(0, 10);
function withSale(L, s) {
  const t = { id: '__whatif', account: s.account, date: s.date, amount: Math.round(s.units * s.price * 100) - (s.fees || 0), payee: '', cleared: true, inv: { action: 'sell', security: s.security, units: s.units, price: s.price, fees: s.fees || 0 } };
  return { ...L, transactions: [...L.transactions, t] };
}
// tax on a year's net gain, given what's known of income
function cgtFor(L, y, net) {
  if (net <= 0) return { tax: 0, taxable: 0, how: 'none' };
  const R = taxRates(y), inc = L.settings?.income?.[y];
  if (inc != null) {
    const e = estimateTax(y, { other: inc, gains: net, scot: !!L.settings?.scottish });
    return { tax: e.gains.tax, taxable: e.gains.taxable, how: 'income', band: e.band, rates: R.cgt };
  }
  const band = L.settings?.taxBand || 'basic';
  const taxable = Math.max(0, net - R.cgtExempt);
  const rate = band === 'basic' ? R.cgt[0] : R.cgt[1];
  return { tax: Math.round(taxable * rate), taxable, how: 'band', band, rate, rates: R.cgt };
}
export function sellPreview(L, { account, security, units, price, date, fees = 0 }) {
  const a = accountById(L, account);
  const h = holdings(L, account, date).find((x) => x.security === security);
  const held = h ? h.units : 0;
  units = Math.min(Math.max(0, units), held);
  price = price ?? priceOn(L, security, date)?.price ?? 0;
  const proceeds = Math.round(units * price * 100) - fees;
  if (!a || !held || !price) return { ok: false, held, price };
  if (isTaxFree(a)) return { ok: true, taxFree: true, held, units, price, proceeds, account: a };
  const y = taxYearOf(date);
  const base = cgtReport(L, y);
  const after = cgtReport(withSale(L, { account, security, units, price, date, fees }), y);
  const me = after.disposals.find((d) => d.date === date && d.security?.id === security && Math.abs(d.units - units) < 1e-9 && d.proceeds === proceeds) || null;
  const gain = me ? me.gain : 0, cost = me ? me.cost : 0;
  const t0 = cgtFor(L, y, base.net), t1 = cgtFor(L, y, after.net);
  const tax = t1.tax - t0.tax;
  const aeaLeft = Math.max(0, base.aea - Math.max(0, base.net));
  const perUnit = units ? gain / units : 0;
  // the most that could be sold this tax year with no tax
  const freeUnits = perUnit > 0 ? Math.min(held, Math.floor(aeaLeft / perUnit)) : held;
  // selling the rest after the tax year ends
  let split = null;
  const nextStart = taxYearRange(y + 1)[0];
  if (tax > 0 && freeUnits < units) {
    const nowU = freeUnits, restU = units - freeUnits;
    const yN = y + 1;
    const nb = cgtReport(L, yN);
    const L2 = withSale(L, { account, security, units: restU, price, date: nextStart });
    const na = cgtReport(L2, yN);
    const taxNext = cgtFor(L, yN, na.net).tax - cgtFor(L, yN, nb.net).tax;
    let taxNow = 0;
    if (nowU > 0) { const a2 = cgtReport(withSale(L, { account, security, units: nowU, price, date }), y); taxNow = cgtFor(L, y, a2.net).tax - t0.tax; }
    split = { now: nowU, later: restU, laterDate: nextStart, tax: taxNow + taxNext, saving: tax - (taxNow + taxNext) };
  }
  const due = `${y + 2}-01-31`;
  const mustReport = after.net > after.aea || after.proceeds > 5000000;
  return {
    ok: true, taxFree: false, account: a, held, units, price, proceeds, cost, gain, year: y, aea: base.aea, aeaUsed: Math.max(0, base.net), aeaLeft,
    tax, how: t1.how, band: t1.band, rate: t1.rate, rates: t1.rates, freeUnits, split, due, mustReport, rules: me?.rules || [], joint: a.owner === 'joint', nextStart,
    lossUse: gain < 0 ? -gain : 0,
  };
}
export const nextTaxYearStart = (date) => taxYearRange(taxYearOf(date) + 1)[0];
export { addDay };
