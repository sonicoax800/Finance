// Self Assessment boxes, tax-saving prompts, rental property, gifts and inheritance tax for couples.
// Box numbers are from HMRC's 2026 forms (tax year 2025-26): SA100, SA105 and SA108. Amounts in pence.
import { taxYearRange, taxYearReport, parts, accountById, toBase, currencyOf, categoryName, isTaxFree, inNetWorth } from './ledger.js';
import { cgtReport, pensionContributions, pensionAllowance, holdings, valueOf } from './invest.js';
import { estimateTax, taxRates } from './tax.js';
import { kindOf } from './pension.js';

export const SA_FORM_YEAR = 2025; // the tax year the box numbers were checked against
export const ISA_ALLOWANCE = 2000000;

// ---------- rental property (SA105) ----------
export const SA105 = {
  20: 'Total rents and other income from property',
  24: 'Rent, rates, insurance and ground rents',
  25: 'Property repairs and maintenance',
  26: 'Non-residential property finance costs',
  27: 'Legal, management and other professional fees',
  28: 'Costs of services provided, including wages',
  29: 'Other allowable property expenses',
  44: 'Residential property finance costs',
};
export const SA105_SHORT = { 20: 'Rent and income', 24: 'Rent, rates, insurance', 25: 'Repairs', 26: 'Non-residential finance', 27: 'Fees', 28: 'Services and wages', 29: 'Other costs', 44: 'Mortgage interest (credit)' };
export const RENTAL_CATEGORIES = [
  ['Rental: Rent received', 20], ['Rental: Insurance and ground rent', 24], ['Rental: Repairs', 25],
  ['Rental: Agent and legal fees', 27], ['Rental: Services and wages', 28], ['Rental: Other costs', 29], ['Rental: Mortgage interest', 44],
];
export function rentalYear(L, y) {
  const [from, to] = taxYearRange(y);
  const box = new Map(L.categories.filter((c) => c.sa105).map((c) => [c.id, +c.sa105]));
  const boxes = Object.fromEntries(Object.keys(SA105).map((k) => [k, 0]));
  const byProp = new Map();
  for (const t of L.transactions) {
    if (t.date < from || t.date > to) continue;
    for (const p of parts(t)) {
      const b = box.get(p.category); if (!b) continue;
      const v = toBase(L, p.amount, currencyOf(L, t.account));
      const amt = b === 20 ? v : -v;
      boxes[b] += amt;
      const k = t.prop || '';
      const r = byProp.get(k) || byProp.set(k, { income: 0, costs: 0 }).get(k);
      if (b === 20) r.income += amt; else r.costs += amt;
    }
  }
  const expenses = [24, 25, 26, 27, 28, 29].reduce((s, k) => s + boxes[k], 0);
  const income = boxes[20];
  // £1,000 property allowance instead of actual costs, if it's better
  const useAllowance = income > 0 && expenses + boxes[44] < 100000;
  const profit = Math.max(0, income - (useAllowance ? Math.min(100000, income) : expenses));
  return { year: y, boxes, income, expenses, finance: boxes[44], profit, useAllowance, financeCredit: Math.round(Math.min(boxes[44], profit) * 0.2), byProp, any: income !== 0 || expenses !== 0 || boxes[44] !== 0 };
}

// equity in each property: latest value less linked mortgage
export function propertyEquity(L, today) {
  return L.accounts.filter((a) => a.type === 'property' && !a.closed).map((a) => {
    const value = toBase(L, valueOf(L, a.id, today), currencyOf(L, a.id));
    const loan = a.property?.mortgage ? accountById(L, a.property.mortgage) : null;
    const owed = loan ? Math.abs(toBase(L, valueOf(L, loan.id, today), currencyOf(L, loan.id))) : 0;
    const vals = L.valuations.filter((v) => v.account === a.id && v.value != null).sort((x, z) => x.date.localeCompare(z.date));
    return { a, value, loan, owed, equity: value - owed, ltv: value ? owed / value : null, vals, let: !!a.property?.let };
  });
}

// ---------- Self Assessment helper ----------
export function saBoxes(L, y, other = null) {
  const rep = taxYearReport(L, y);
  const cg = cgtReport(L, y);
  const pc = pensionContributions(L, y);
  const rent = rentalYear(L, y);
  const ras = pc.rows.filter((r) => r.ras).reduce((s, r) => s + r.gross, 0);
  const R = taxRates(y);
  const groups = [];
  groups.push({ form: 'SA100', page: 'TR 3', title: 'Interest and dividends', rows: [
    { box: '2', label: 'Untaxed UK interest', value: Math.max(0, rep.interest), note: 'From taxable accounts only; ISA interest is left out.' },
    { box: '4', label: 'Dividends from UK companies, the amount received', value: Math.max(0, rep.dividend), note: 'Includes fund distributions; foreign dividends over £500 go on the Foreign pages instead.' },
  ] });
  groups.push({ form: 'SA100', page: 'TR 4', title: 'Tax reliefs', rows: [
    { box: '1', label: 'Payments to pensions where the provider claims basic-rate relief', value: ras, note: 'What you paid plus the basic-rate tax the provider added (you pay £80, enter £100). Leave out payments taken from your salary before tax.' },
    { box: '5', label: 'Gift Aid payments made in the year', value: rep.giftaid, note: 'The amount you actually gave, not including the tax the charity claims.' },
  ] });
  const needCg = cg.net > cg.aea || cg.proceeds > 5000000 || cg.losses > 0;
  groups.push({ form: 'SA108', page: 'CG 2', title: 'Capital gains: listed shares and securities', needed: needCg,
    why: needCg ? 'Needed: gains are over the annual exempt amount, proceeds are over £50,000, or you want to claim a loss.' : `Probably not needed: gains are under the ${pounds(cg.aea)} exemption and proceeds under £50,000.`,
    rows: [
      { box: '23', label: 'Number of disposals', value: cg.disposals.length, count: true },
      { box: '24', label: 'Disposal proceeds', value: cg.proceeds },
      { box: '25', label: 'Allowable costs, including purchase price', value: cg.disposals.reduce((s, d) => s + d.cost, 0) },
      { box: '26', label: 'Gains in the year, before losses', value: cg.gains },
      { box: '27', label: 'Losses in the year', value: cg.losses },
    ] });
  if (rent.any) groups.push({ form: 'SA105', page: 'UKP 1', title: 'UK property', needed: rent.income > 100000 || rent.expenses > 0,
    why: rent.useAllowance ? 'Your costs are under £1,000, so the £1,000 property income allowance (box 20.1) is the better claim; leave boxes 24 to 29 empty.' : 'Profit is rent less the costs in boxes 24 to 29. Mortgage interest on homes you let goes in box 44 and gives a 20% tax credit instead.',
    rows: [
      ...Object.entries(SA105).filter(([k]) => k === '20' || k === '44' || !rent.useAllowance).map(([k, label]) => ({ box: k, label, value: rent.boxes[k] })),
      ...(rent.useAllowance ? [{ box: '20.1', label: 'Property income allowance', value: Math.min(100000, rent.income) }] : []),
    ] });
  const est = other != null ? estimateTax(y, { other: other + rent.profit, savings: Math.max(0, rep.interest), dividends: Math.max(0, rep.dividend), gains: Math.max(0, cg.net), scot: !!L.settings?.scottish }) : null;
  return { year: y, groups, rep, cg, pc, rent, est, rates: R, checked: y === SA_FORM_YEAR };
}

// ---------- ways to save tax this year ----------
export function taxPrompts(L, y, today, other = null) {
  const [, end] = taxYearRange(y);
  const days = Math.max(0, Math.round((Date.parse(end) - Date.parse(today)) / 86400000));
  const rep = taxYearReport(L, y);
  const cg = cgtReport(L, y);
  const R = taxRates(y);
  const out = [];
  const isaLeft = Math.max(0, ISA_ALLOWANCE - rep.isaSubs);
  if (isaLeft > 0) out.push({ id: 'isa', title: `${pounds(isaLeft)} of your ISA allowance left`, body: `You've paid ${pounds(rep.isaSubs)} into ISAs this tax year. Anything unused is lost on 5 April. Interest, dividends and gains inside an ISA are tax-free.`, size: isaLeft });
  // taxable savings that could move into an ISA
  const cashOut = L.accounts.filter((a) => !a.closed && !isTaxFree(a) && ['savings'].includes(a.type)).reduce((s, a) => s + Math.max(0, toBase(L, valueOf(L, a.id, today), currencyOf(L, a.id))), 0);
  if (cashOut > 0 && isaLeft > 0) out.push({ id: 'isaMove', title: `${pounds(Math.min(cashOut, isaLeft))} of taxable savings could go into an ISA`, body: `You hold ${pounds(cashOut)} in taxable savings accounts.`, size: Math.min(cashOut, isaLeft) / 10 });
  // personal savings allowance
  if (other != null) {
    const est = estimateTax(y, { other, savings: Math.max(0, rep.interest), dividends: Math.max(0, rep.dividend), gains: Math.max(0, cg.net), scot: !!L.settings?.scottish });
    const psa = R.psa[est.band];
    if (rep.interest > psa) out.push({ id: 'psa', title: `Interest is ${pounds(rep.interest - psa)} over your savings allowance`, body: `As a ${est.band}-rate taxpayer your personal savings allowance is ${pounds(psa)}. Interest above it is taxed (about ${pounds(est.savings.tax)} this year) unless it's in an ISA.`, size: est.savings.tax * 5 });
    if (rep.dividend > R.dividendAllowance) out.push({ id: 'div', title: `Dividends are ${pounds(rep.dividend - R.dividendAllowance)} over the ${pounds(R.dividendAllowance)} allowance`, body: 'Holding shares and funds in an ISA or pension keeps dividends tax-free. A "bed and ISA" moves them across.', size: est.dividends.tax * 5 });
    if (rep.giftaid > 0 && est.band !== 'basic') out.push({ id: 'giftaid', title: `Claim higher-rate relief on ${pounds(rep.giftaid)} of Gift Aid`, body: `As a ${est.band}-rate taxpayer you can claim about ${pounds(Math.round(rep.giftaid * 1.25 * (est.band === 'higher' ? 0.2 : 0.25)))} back by entering your donations on your tax return (SA100 page TR 4, box 5).`, size: rep.giftaid });
    const pa = pensionAllowance(L, y);
    if (est.band !== 'basic' && pa.available > 0) out.push({ id: 'pension', title: 'Pension payments get relief at your top rate', body: `Each £100 you put into a pension costs ${est.band === 'higher' ? '£60' : '£55'} after higher-rate relief claimed through your return. You have about ${pounds(pa.available)} of allowance including carry-forward.`, size: 50000 });
    if (other > 10000000 && other < 12514000) out.push({ id: 'taper', title: 'Your income is in the £100,000 to £125,140 band', body: 'Here your personal allowance shrinks by £1 for every £2, an effective 60% tax rate. Pension contributions or Gift Aid bring your adjusted income down and restore it.', size: 300000 });
  }
  // capital gains allowance
  const unrealised = L.accounts.filter((a) => !a.closed && !isTaxFree(a) && ['investment'].includes(a.type)).flatMap((a) => holdings(L, a.id, today)).reduce((s, h) => s + Math.max(0, h.gain), 0);
  const aeaLeft = Math.max(0, cg.aea - Math.max(0, cg.net));
  if (unrealised > 0 && aeaLeft > 0) out.push({ id: 'cgt', title: `${pounds(aeaLeft)} of capital gains allowance unused`, body: `You have about ${pounds(unrealised)} of gains in taxable investments. Selling enough to use the allowance (and buying back in an ISA, or after 30 days) resets the cost and stops gains building up.`, size: aeaLeft / 3 });
  // pension carry-forward expiring
  const pa = pensionAllowance(L, y);
  if (pa.expiring > 0 && pa.previous.length) out.push({ id: 'carry', title: `${pounds(pa.expiring)} of pension allowance from ${pa.previous[0].year}/${String(pa.previous[0].year + 1).slice(2)} expires on 5 April`, body: 'Unused annual allowance can be carried forward for three years, but only if you earn at least as much as you pay in.', size: pa.expiring / 10 });
  return { days, end, items: out.sort((a, b) => b.size - a.size) };
}
const pounds = (p) => '£' + Math.round((p || 0) / 100).toLocaleString('en-GB');

// ---------- gifts and inheritance tax ----------
export const NRB = 32500000, RNRB = 17500000, RNRB_TAPER = 200000000;
export const ANNUAL_EXEMPTION = 300000, SMALL_GIFT = 25000;
export const GIFT_KINDS = { normal: 'Gift', wedding: 'Wedding or civil partnership', income: 'Regular, out of income', spouse: 'To spouse or civil partner', charity: 'To charity' };
const WEDDING_LIMIT = { child: 500000, grandchild: 250000, other: 100000 };
const taxYearStart = (d) => (d.slice(5) >= '04-06' ? +d.slice(0, 4) : +d.slice(0, 4) - 1);
const yearsBetween = (a, b) => (Date.parse(b) - Date.parse(a)) / (365.25 * 86400000);

// Applies the exemptions in date order and returns what still counts, with the 7-year clock.
export function giftsRegister(gifts, today) {
  const list = [...(gifts || [])].sort((a, b) => a.date.localeCompare(b.date));
  const used = new Map(); // tax year -> annual exemption used
  const rows = [];
  for (const g of list) {
    let exempt = 0, why = [];
    const amt = g.amount || 0;
    if (g.kind === 'spouse' || g.kind === 'charity') { exempt = amt; why.push(GIFT_KINDS[g.kind]); }
    else if (g.kind === 'income') { exempt = amt; why.push('Out of income'); }
    else {
      if (g.kind === 'wedding') { const w = Math.min(amt, WEDDING_LIMIT[g.rel || 'other']); exempt += w; if (w) why.push('Wedding'); }
      if (amt <= SMALL_GIFT && !exempt && g.kind === 'normal' && g.small) { exempt = amt; why.push('Small gift'); }
      const ty = taxYearStart(g.date);
      // annual exemption: this year's, then last year's unused
      let left = amt - exempt;
      for (const yy of [ty, ty - 1]) {
        if (left <= 0) break;
        const room = ANNUAL_EXEMPTION - (used.get(yy) || 0);
        const take = Math.min(left, Math.max(0, room));
        if (take > 0) { used.set(yy, (used.get(yy) || 0) + take); exempt += take; left -= take; why.push(yy === ty ? 'Annual exemption' : "Last year's annual exemption"); }
      }
    }
    const counts = Math.max(0, amt - exempt);
    const age = yearsBetween(g.date, today);
    const clear = new Date(Date.parse(g.date)); clear.setUTCFullYear(clear.getUTCFullYear() + 7);
    rows.push({ g, exempt, counts, why: [...new Set(why)], age, clearDate: clear.toISOString().slice(0, 10), live: counts > 0 && age < 7 });
  }
  rows.used = used; // tax year -> annual exemption used
  return rows;
}
// Taper relief on tax due on a gift: by years between gift and death
export function taperRate(years) { return years < 3 ? 1 : years < 4 ? 0.8 : years < 5 ? 0.6 : years < 6 ? 0.4 : years < 7 ? 0.2 : 0; }

// Inheritance tax if death were today, for one person or the second of a couple.
// opts: { couple: bool, partnerEstate (pence), transferNRB: 0..1 (share of a late partner's band unused), transferRNRB: 0..1, leaveToSpouse: bool }
export function iht(L, today, opts = {}) {
  const accts = L.accounts.filter((a) => !a.closed && inNetWorth(a));
  let other = 0, home = 0, pots = 0;
  const share = (a) => (!L.settings?.couple?.on ? 1 : a.owner === 'partner' ? 0 : a.owner === 'joint' ? 0.5 : 1);
  for (const a of accts) {
    if (!share(a)) continue;
    const v = Math.round(toBase(L, valueOf(L, a.id, today), currencyOf(L, a.id)) * share(a));
    if (a.type === 'pension') { if (kindOf(a) === 'dc' && today >= '2027-04-06') pots += v; continue; }
    if (a.type === 'property' && a.home !== false && !a.property?.let) home += v;
    other += v;
  }
  // pension pots count from 6 April 2027 even if today is before: show both
  const potsLater = accts.filter((a) => a.type === 'pension' && kindOf(a) === 'dc' && share(a)).reduce((s, a) => s + toBase(L, valueOf(L, a.id, today), currencyOf(L, a.id)), 0);
  const gifts = giftsRegister(L.settings?.estate?.gifts, today).filter((r) => r.live);
  const giftTotal = gifts.reduce((s, r) => s + r.counts, 0);
  const calc = (estateValue, homeValue, nrbShare, rnrbShare) => {
    const nrb = Math.round(NRB * (1 + nrbShare));
    const taper = Math.max(0, Math.floor((estateValue - RNRB_TAPER) / 2));
    const rnrbMax = Math.round(RNRB * (1 + rnrbShare));
    const rnrb = homeValue > 0 ? Math.max(0, Math.min(rnrbMax, homeValue) - taper) : 0;
    // gifts in the last 7 years use the nil-rate band first
    const nrbAfterGifts = Math.max(0, nrb - giftTotal);
    let bandLeft = nrb, giftTaxDue = 0;
    for (const r of gifts) { const over = Math.max(0, r.counts - bandLeft); bandLeft = Math.max(0, bandLeft - r.counts); giftTaxDue += Math.round(over * 0.4 * taperRate(r.age)); }
    const taxable = Math.max(0, estateValue - nrbAfterGifts - rnrb);
    return { nrb, rnrb, bands: nrbAfterGifts + rnrb, taxable, tax: Math.round(taxable * 0.4), giftTax: giftTaxDue };
  };
  const mine = other + pots;
  const mineLater = other + potsLater;
  const o = opts;
  let single, couple = null;
  single = calc(mineLater, home, o.transferNRB || 0, o.transferRNRB || 0);
  if (o.couple) {
    // first death: everything to the spouse is exempt, bands pass across unused. Second death: both estates with double bands.
    const partner = o.partnerEstate || 0, partnerHome = o.partnerHome || 0;
    const both = mineLater + partner;
    const second = calc(both, home + partnerHome, 1, 1);
    couple = { both, ...second };
  }
  return { other, home, pots, potsLater, mine, mineLater, gifts, giftTotal, single, couple, potsFrom: '2027-04-06' };
}
