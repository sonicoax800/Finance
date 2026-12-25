// Retirement planning across all pensions: state pension, final salary, pots.
// Figures are a guide in today's money; check gov.uk and your providers before deciding.
import { accountById, taxYearOf, taxYearRange, toBase, currencyOf, inNetWorth } from './ledger.js';
import { valueOf, pensionAllowance, annualAllowance } from './invest.js';
import { estimateTax } from './tax.js';
import { pensionAccounts, kindOf, statements, dbGrowth, pensionFlows, ageOn } from './pension.js';

const DAY = 86400000, YEAR = 365.25 * DAY;
export const LSA = 26827500;          // lump sum allowance (standard), 2024/25 onwards
export const NRB = 32500000;          // inheritance tax nil-rate band, frozen to 5 April 2031
export const RNRB = 17500000;         // residence nil-rate band, frozen to 5 April 2031
export const RNRB_TAPER = 200000000;  // RNRB reduced £1 for every £2 over £2m
export const PENSIONS_IN_IHT = '2027-04-06';
// Full new State Pension a year by tax year (for estimates when no forecast is entered)
export const STATE_FULL = { 2026: 1254760, 2027: 1303640 };
export const stateFull = (y) => STATE_FULL[y] || STATE_FULL[Math.max(...Object.keys(STATE_FULL).map(Number).filter((k) => k <= y))] || STATE_FULL[2026];

const addYears = (iso, n) => { const [y, m, d] = iso.split('-').map(Number); return new Date(Date.UTC(y + n, m - 1, d)).toISOString().slice(0, 10); };
const addMonths = (iso, n) => { const [y, m, d] = iso.split('-').map(Number); return new Date(Date.UTC(y, m - 1 + n, d)).toISOString().slice(0, 10); };

export { spaDate } from './pension.js';
import { spaDate } from './pension.js';

// ---------- assumptions ----------
export const DEFAULT_PLAN = { retireAge: 65, growth: 5, inflation: 2.5, untilAge: 95, lastsBy: 'age', lastYears: 30, tfc: 'upfront', otherTfcTaken: 0 };
// Money can last until an age, or for a number of years from the retirement age (25, 30, 35…)
const withEnd = (p) => (p.lastsBy === 'years' ? { ...p, untilAge: Math.round(p.retireAge + (+p.lastYears || 30)) } : p);
export const planSettings = (L) => withEnd({ ...DEFAULT_PLAN, ...(L.settings?.penPlan || {}) });
const realRate = (growthPct, inflPct, chargePct = 0) => (1 + (growthPct - chargePct) / 100) / (1 + inflPct / 100) - 1;

// Average money going into a pot each month over the last year (as the provider sees it)
export function monthlyIn(L, id, today) {
  const a = accountById(L, id);
  if (a?.pension?.contrib != null && a.pension.contrib !== '') return Number(a.pension.contrib);
  // The typical month over the last year (the middle value), so a one-off lump sum or transfer
  // in from another pension isn't mistaken for a regular payment.
  const months = new Map();
  for (let i = 0; i < 12; i++) { const d = new Date(Date.parse(today)); d.setUTCDate(1); d.setUTCMonth(d.getUTCMonth() - i); months.set(d.toISOString().slice(0, 7), 0); }
  for (const f of pensionFlows(L, id)) if (f.amount > 0 && months.has(f.date.slice(0, 7))) months.set(f.date.slice(0, 7), months.get(f.date.slice(0, 7)) + f.amount);
  const v = [...months.values()].sort((a, b) => a - b);
  return Math.round((v[5] + v[6]) / 2);
}

// A pot's value on a future date: growth less charges, with payments in while you're paying in
export function projectPot(L, id, today, toDate, plan = planSettings(L)) {
  const a = accountById(L, id);
  const now = valueOf(L, id, today);
  const months = Math.max(0, Math.round((Date.parse(toDate) - Date.parse(today)) / (YEAR / 12)));
  const charge = parseFloat(a?.pension?.charge) || 0;
  const growth = potGrowthRate(a, plan);
  const rNom = Math.pow(1 + (growth - charge) / 100, 1 / 12) - 1;
  const infl = Math.pow(1 + plan.inflation / 100, 1 / 12) - 1;
  const pay = a?.pension?.status === 'active' ? monthlyIn(L, id, today) : 0;
  let v = now;
  for (let i = 0; i < months; i++) v = v * (1 + rNom) + pay;
  const real = v / Math.pow(1 + infl, months);
  return { now, nominal: Math.round(v), real: Math.round(real), months, monthly: pay, charge, growth };
}

// A pot's own growth rate, if set, otherwise the plan's
export const potGrowthRate = (a, plan) => { const g = parseFloat(a?.pension?.growth); return isFinite(g) ? g : plan.growth; };

// How a final salary or State Pension rises once it's being paid, as a yearly % for a given inflation
export const INCREASE_MODES = { cpi: 'In line with inflation', capped: 'With inflation, up to a cap', fixed: 'A fixed % each year', none: "Doesn't increase" };
export function increaseRate(a, inflation) {
  const m = a?.pension?.incMode || 'cpi', x = parseFloat(a?.pension?.incRate);
  if (m === 'none') return 0;
  if (m === 'fixed') return isFinite(x) ? x : inflation;
  if (m === 'capped') return Math.min(inflation, isFinite(x) ? x : 5);
  return inflation;
}
export const increaseLabel = (a) => {
  const m = a?.pension?.incMode || 'cpi', x = a?.pension?.incRate;
  return m === 'capped' ? `with inflation, up to ${x || 5}% a year` : m === 'fixed' ? `${x || 0}% a year` : m === 'none' ? 'no yearly increases' : 'in line with inflation';
};

// Yearly cost of a pot's charges at today's value
export const chargeCost = (L, id, today) => { const a = accountById(L, id); const c = parseFloat(a?.pension?.charge); return c ? Math.round(valueOf(L, id, today) * c / 100) : null; };

// Final salary: amount if taken at a different date, using reduction or increase factors per year
export function dbAt(a, latest, dob, takeDate) {
  if (!latest) return null;
  const base = latest.atDate || (latest.atAge && dob && !/^\d{4}$/.test(String(dob)) ? addYears(dob, +latest.atAge) : a.pension?.accessDate);
  if (!base || !takeDate) return { amount: latest.pension, lump: latest.lump || 0, from: base || takeDate };
  const years = (Date.parse(base) - Date.parse(takeDate)) / YEAR;
  const early = parseFloat(a.pension?.earlyFactor); const late = parseFloat(a.pension?.lateFactor);
  let f = 1;
  if (years > 0.01) f = Math.max(0, 1 - years * (isNaN(early) ? 4 : early) / 100);
  else if (years < -0.01) f = 1 + -years * (isNaN(late) ? 5 : late) / 100;
  return { amount: Math.round(latest.pension * f), lump: Math.round((latest.lump || 0) * f), from: takeDate, base, factor: f };
}

// ---------- tax-free cash ----------
export function taxFreeCash(L, today) {
  const plan = planSettings(L);
  const pots = pensionAccounts(L).filter((a) => kindOf(a) === 'dc');
  const takenPots = pots.reduce((s, a) => s + (Number(a.pension?.tfcTaken) || 0), 0);
  const finals = pensionAccounts(L).filter((a) => kindOf(a) === 'db');
  const used = takenPots + (Number(plan.otherTfcTaken) || 0);
  const left = Math.max(0, LSA - used);
  const potQuarter = pots.map((a) => ({ a, value: valueOf(L, a.id, today), quarter: a.pension?.tfc === false ? 0 : Math.round(valueOf(L, a.id, today) / 4), off: a.pension?.tfc === false, taken: Number(a.pension?.tfcTaken) || 0 }));
  const dbLumps = finals.map((a) => ({ a, lump: dbGrowth(L, a.id).latest?.lump || 0 }));
  const wanted = potQuarter.reduce((s, x) => s + x.quarter, 0) + dbLumps.reduce((s, x) => s + x.lump, 0);
  return { allowance: LSA, used, left, pots: potQuarter, finals: dbLumps, wanted, capped: wanted > left };
}

// ---------- the income plan ----------
// Year-by-year income from the chosen retirement age until `untilAge`, in today's money.
export function incomePlan(L, today, dob, override = {}) {
  const plan = withEnd({ ...planSettings(L), ...override });
  if (!dob || /^\d{4}$/.test(String(dob))) return { needDob: true, plan };
  const retire = addYears(dob, plan.retireAge);
  const start = retire > today ? retire : today;
  const accts = pensionAccounts(L);
  // Each pot is taken from its own date (its "date you plan to take it", or the retirement age),
  // grown until then, then pays a level income in today's money until untilAge.
  const tfcInfo = taxFreeCash(L, today);
  let tfcLeft0 = tfcInfo.left;
  const end = addYears(dob, plan.untilAge);
  const pots = accts.filter((a) => kindOf(a) === 'dc')
    .map((a) => { const from = !plan.allAtRetire && a.pension?.accessDate && a.pension.accessDate > today ? a.pension.accessDate : start; return { a, from }; })
    .sort((x, y) => x.from.localeCompare(y.from))
    .map(({ a, from }) => {
      const p = projectPot(L, a.id, today, from, plan);
      const atStart = toBase(L, p.real, currencyOf(L, a.id));
      let lump = 0;
      const tfcOn = a.pension?.tfc !== false;
      if (plan.tfc === 'upfront' && tfcOn) { lump = Math.min(Math.round(atStart / 4), tfcLeft0); tfcLeft0 -= lump; }
      const rest = atStart - lump;
      const years = Math.max(1, Math.round((Date.parse(end) - Date.parse(from)) / YEAR));
      const r = realRate(p.growth, plan.inflation, p.charge);
      const perYear = Math.round(r === 0 ? rest / years : (rest * r) / (1 - Math.pow(1 + r, -years)) / (1 + r)); // taken at the start of each year
      return { a, from, p, atStart, lump, rest, years, r, perYear, total: perYear * years, tfcOn };
    });
  const potAtRetire = pots.reduce((s, x) => s + x.atStart, 0);
  const lump = pots.reduce((s, x) => s + x.lump, 0);
  const draw = pots.reduce((s, x) => s + x.perYear, 0);
  const r = pots.length ? pots[0].r : realRate(plan.growth, plan.inflation);
  const years = Math.max(1, plan.untilAge - Math.min(plan.retireAge, ...pots.map((x) => ageOn(dob, x.from) ?? plan.retireAge)));
  // final salary: from each scheme's chosen date (normal date unless a take-from age is set)
  const finals = accts.filter((a) => kindOf(a) === 'db').map((a) => {
    const latest = dbGrowth(L, a.id).latest;
    const takeAge = plan.allAtRetire ? plan.retireAge : a.pension?.takeAge ? +a.pension.takeAge : null;
    const d = dbAt(a, latest, dob, takeAge ? addYears(dob, takeAge) : null);
    return { a, ...(d || { amount: 0, lump: 0, from: null }), inc: increaseRate(a, plan.inflation) };
  });
  // state pensions: forecast, or the full new State Pension, from State Pension age
  const states = accts.filter((a) => kindOf(a) === 'state').map((a) => {
    const st = statements(L, a.id).filter((v) => v.pension); const last = st[st.length - 1];
    return { a, amount: last?.pension || 0, from: a.pension?.accessDate || spaDate(dob), inc: increaseRate(a, plan.inflation) };
  });
  const rows = [];
  let tfcLeft = tfcInfo.left - lump;
  const firstAge = Math.min(plan.retireAge, ...pots.map((x) => ageOn(dob, x.from) ?? plan.retireAge));
  for (let i = 0; firstAge + i < plan.untilAge; i++) {
    const age = firstAge + i;
    const d0 = addYears(dob, age), d1 = addYears(dob, age + 1);
    if (d1 <= today) continue;
    // in today's money: a pension rising slower than inflation falls behind each year it's paid
    const real = (x) => (x.from && d0 > x.from ? Math.pow((1 + x.inc / 100) / (1 + plan.inflation / 100), (Date.parse(d0) - Date.parse(x.from)) / YEAR) : 1);
    const share = (from) => (!from ? 0 : from >= d1 ? 0 : from <= d0 ? 1 : (Date.parse(d1) - Date.parse(from)) / (Date.parse(d1) - Date.parse(d0)));
    const state = states.reduce((s, x) => s + Math.round(x.amount * share(x.from) * real(x)), 0);
    const db = finals.reduce((s, x) => s + Math.round(x.amount * share(x.from) * real(x)), 0);
    const dbLump = finals.reduce((s, x) => s + (x.from && x.from >= d0 && x.from < d1 ? x.lump : 0), 0);
    let fromPots = pots.reduce((s, x) => s + Math.round(x.perYear * share(x.from)), 0), taxFree = 0;
    if (plan.tfc === 'each' && tfcLeft > 0) {
      const eligible = pots.filter((x) => x.tfcOn).reduce((s, x) => s + Math.round(x.perYear * share(x.from)), 0);
      taxFree = Math.min(Math.round(eligible / 4), tfcLeft); tfcLeft -= taxFree;
    }
    const taxable = state + db + fromPots - taxFree;
    const tax = Math.round(estimateTax(taxYearOf(today), { other: taxable }).other.tax || 0);
    const potLump = pots.reduce((s, x) => s + (x.from >= d0 && x.from < d1 ? x.lump : 0), 0) + (i === 0 ? pots.filter((x) => x.from < d0).reduce((s, x) => s + x.lump, 0) : 0);
    const nominal = Math.pow(1 + plan.inflation / 100, Math.max(0, (Date.parse(d0) - Date.parse(today)) / YEAR));
    rows.push({ nominal, age, from: d0, state, db, pots: fromPots - taxFree, taxFree, lump: potLump + dbLump, gross: state + db + fromPots, tax, net: state + db + fromPots - tax });
  }
  const first = rows[0], full = rows.find((x) => x.state > 0 && rows.indexOf(x) > 0 && x.state === Math.max(...rows.map((y) => y.state)));
  return { plan, retire, start, pots, potAtRetire, lump, drawPerYear: Math.round(draw), finals, states, rows, first, full, realRate: r };
}

// ---------- payments in, by tax year ----------
export function contributionsByYear(L, id, years = 4, today) {
  const a = accountById(L, id);
  const out = [];
  const y0 = taxYearOf(today);
  for (let y = y0; y > y0 - years; y--) {
    const [from, to] = taxYearRange(y);
    let you = 0, relief = 0, employer = 0, other = 0, out_ = 0;
    for (const t of L.transactions) {
      if (t.date < from || t.date > to) continue;
      if (t.to === id && t.account !== id) { const amt = t.toAmount || -t.amount; you += amt; if (a.ras) relief += Math.round(amt / 4); }
      else if (t.account === id && !t.to && !t.inv && t.amount > 0 && t.pin) {
        if (t.pin === 'employer') employer += t.amount; else if (t.pin === 'relief') relief += t.amount; else other += t.amount;
      } else if (t.account === id && t.to) out_ += -t.amount;
    }
    if (you || relief || employer || other || out_) out.push({ year: y, you, relief, employer, other, total: you + relief + employer + other, out: out_ });
  }
  return out;
}

// Money purchase annual allowance applies once any pot has been flexibly accessed
export const flexiDate = (L) => pensionAccounts(L, { closed: true }).map((a) => a.pension?.flexiDate).filter(Boolean).sort()[0] || null;
export function allowanceSummary(L, today) {
  const y = taxYearOf(today);
  const fd = flexiDate(L);
  const mpaa = !!fd && fd <= taxYearRange(y)[1];
  return { ...pensionAllowance(L, y, { mpaa }), flexiDate: fd, standard: annualAllowance(y) };
}

// ---------- drawdown ----------
export function drawdown(L, id, today, dob, plan = planSettings(L)) {
  const a = accountById(L, id);
  const flows = pensionFlows(L, id);
  const from = new Date(Date.parse(today) - 365 * DAY).toISOString().slice(0, 10);
  // money taken out over the last year, before tax where the withdrawal records it
  const outs = L.transactions.filter((t) => t.account === id && t.to && t.date > from && t.date <= today);
  const lastYear = outs.reduce((s, t) => s + (t.pw?.gross || -t.amount), 0) || Math.max(0, -flows.filter((f) => f.date > from && f.date <= today && f.amount < 0).reduce((s, f) => s + f.amount, 0));
  const [ty0] = taxYearRange(taxYearOf(today));
  const wd = L.transactions.filter((t) => t.account === id && t.to && t.date >= ty0 && t.date <= today);
  const thisYear = wd.reduce((s, t) => ({ net: s.net + -t.amount, gross: s.gross + (t.pw?.gross || -t.amount), tax: s.tax + (t.pw?.tax || 0), free: s.free + (t.pw?.free || 0) }), { net: 0, gross: 0, tax: 0, free: 0 });
  const value = valueOf(L, id, today);
  // how long the pot lasts at the last year's rate, in today's money
  const r = realRate(plan.growth, plan.inflation, parseFloat(a?.pension?.charge) || 0);
  let v = value, years = 0;
  if (lastYear > 0) { while (v > 0 && years < 60) { v = (v - lastYear) * (1 + r); years++; } }
  const age = ageOn(dob, today);
  return { value, lastYear, thisYear, years: lastYear > 0 ? (years >= 60 ? null : years) : null, untilAge: lastYear > 0 && age != null && years < 60 ? age + years : null, rate: value ? lastYear / value : null };
}

// ---------- estate and inheritance tax ----------
// A rough guide: everything you own (net worth) plus pension pots, against the nil-rate bands.
// Leaves out gifts, reliefs, exemptions and anything left to a spouse or civil partner.
export function estate(L, today) {
  const accts = L.accounts.filter((a) => !a.closed && inNetWorth(a));
  let other = 0, home = 0, pots = 0;
  for (const a of accts) {
    const v = toBase(L, valueOf(L, a.id, today), currencyOf(L, a.id));
    if (a.type === 'pension') { if (kindOf(a) === 'dc') pots += v; continue; }
    if (a.type === 'property' && a.home !== false) home += v;
    other += v;
  }
  const total = other + pots;
  const taper = Math.max(0, Math.floor((total - RNRB_TAPER) / 2));
  const rnrb = home > 0 ? Math.max(0, Math.min(RNRB, home) - taper) : 0;
  const bands = NRB + rnrb;
  const iht = (v) => Math.max(0, Math.round((v - bands) * 0.4));
  return { other, home, pots, before: other, after: total, bands, rnrb, ihtBefore: iht(other), ihtAfter: iht(total), from: PENSIONS_IN_IHT, applies: today >= PENSIONS_IN_IHT };
}
