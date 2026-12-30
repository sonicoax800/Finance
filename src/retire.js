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
// ---------- annuities ----------
// Typical rates for a healthy person, single life with a 5-year guarantee, per £100 of pot a year.
// From Hargreaves Lansdown's published examples dated 10 December 2026 (level and 3% rising as published;
// RPI-linked published at 65 and scaled by age from the earlier table). Real quotes depend on health,
// postcode and the day. Your own quotes, if you enter them, are used instead.
export const ANNUITY_RATES = {
  level: { 55: 7.03, 60: 7.38, 65: 8.11, 70: 8.80, 75: 9.95 },
  rpi: { 55: 4.29, 60: 4.67, 65: 5.63, 70: 6.52, 75: 7.66 },
  esc3: { 55: 4.95, 60: 5.33, 65: 6.09, 70: 6.86, 75: 8.09 },
};
export const ANNUITY_RATES_DATE = '2026-12-10';
export const ANNUITY_TYPES = { level: 'Level (stays the same)', rpi: 'Rises with inflation (RPI)', esc3: 'Rises 3% a year' };
export const ANNUITY_RATES_NOTE = 'typical rates on 10 December 2026 for a healthy person (single life, 5-year guarantee)';
export function annuityRate(age, type = 'level') {
  const t = ANNUITY_RATES[type] || ANNUITY_RATES.level, ks = Object.keys(t).map(Number).sort((a, b) => a - b);
  if (age <= ks[0]) return t[ks[0]];
  if (age >= ks[ks.length - 1]) return t[ks[ks.length - 1]] + (age - ks[ks.length - 1]) * 0.25;
  const lo = ks.filter((k) => k <= age).pop(), hi = ks.find((k) => k >= age);
  return hi === lo ? t[lo] : +(t[lo] + ((t[hi] - t[lo]) * (age - lo)) / (hi - lo)).toFixed(2);
}
// How a pot is taken: drawdown (with optional phases), an annuity, or a mix of both
export const DEFAULT_TAKE = { mode: 'drawdown', annuityPct: 50, annuityAge: null, annuityType: 'level', annuityRate: null, phases: [] };
export const takeOf = (a, override) => ({ ...DEFAULT_TAKE, ...(a.pension?.take || {}), ...(override || {}) });
export function takeLabel(t, untilAge) {
  const ph = (t.phases || []).filter((x) => x.value > 0).map((x) => `${x.kind === 'amount' ? `£${Math.round(x.value / 100).toLocaleString('en-GB')} a year` : `${x.value}%`} from ${x.from} to ${x.to}`);
  const dd = ph.length ? `drawdown ${ph.join(', then ')}, then the rest spread to ${untilAge}` : `drawdown, spread evenly to ${untilAge}`;
  if (t.mode === 'annuity') return `Annuity${t.annuityAge ? ` at ${t.annuityAge}` : ''}, ${ANNUITY_TYPES[t.annuityType].split(' (')[0].toLowerCase()}`;
  if (t.mode === 'mix') return `${t.annuityPct}% to an annuity${t.annuityAge ? ` at ${t.annuityAge}` : ''}, the rest ${dd}`;
  return dd[0].toUpperCase() + dd.slice(1);
}
// Year by year for one pot, in today's money: drawdown, annuity income and lump sums by age
function simulatePot(x, plan, dob, tfcBox) {
  const t = x.take, r = x.r, infl = plan.inflation / 100;
  const startAge = Math.floor(ageExact(dob, x.from));
  const out = { draw: {}, ann: {}, lump: {}, potAt: {}, runsOut: null, left: 0, annual: 0, boughtAt: null, rate: null };
  let pot = x.rest;
  if (x.lump) out.lump[startAge] = x.lump;
  let annual = 0, annBought = null;
  const annAge = t.mode === 'drawdown' ? null : Math.max(startAge, +t.annuityAge || startAge);
  for (let age = startAge; age < plan.untilAge; age++) {
    const d0 = addYears(dob, age), d1 = addYears(dob, age + 1);
    const f = x.from >= d1 ? 0 : x.from <= d0 ? 1 : (Date.parse(d1) - Date.parse(x.from)) / (Date.parse(d1) - Date.parse(d0));
    if (!f) continue;
    if (annAge != null && age === annAge && annBought == null && pot > 0) {
      const P = t.mode === 'annuity' ? pot : Math.round(pot * Math.min(100, Math.max(0, +t.annuityPct || 0)) / 100);
      let cash = 0;
      if (plan.tfc === 'each' && x.tfcOn && tfcBox.left > 0) { cash = Math.min(Math.round(P / 4), tfcBox.left); tfcBox.left -= cash; out.lump[age] = (out.lump[age] || 0) + cash; }
      const rate = +t.annuityRate || annuityRate(age, t.annuityType);
      annual = Math.round(((P - cash) * rate) / 100); annBought = age; out.boughtAt = age; out.rate = rate; out.annual = annual;
      pot -= P;
    }
    if (annBought != null) {
      const n = age - annBought;
      const factor = t.annuityType === 'rpi' ? 1 : t.annuityType === 'esc3' ? Math.pow(1.03 / (1 + infl), n) : Math.pow(1 / (1 + infl), n);
      out.ann[age] = Math.round(annual * factor * (age === annBought ? f : 1));
    }
    if (t.mode !== 'annuity' && pot > 0) {
      const ph = (t.phases || []).find((p) => age >= +p.from && age < +p.to && p.value > 0);
      let want;
      if (ph) want = ph.kind === 'amount' ? +ph.value : (pot * +ph.value) / 100;
      else { const N = Math.max(1, plan.untilAge - age); want = r === 0 ? pot / N : (pot * r) / (1 - Math.pow(1 + r, -N)) / (1 + r); }
      const draw = Math.round(Math.min(pot, want * f));
      out.draw[age] = draw;
      pot = (pot - draw) * Math.pow(1 + r, f);
      if (pot < 100 && out.runsOut == null && age + 1 < plan.untilAge) { out.runsOut = age + 1; pot = 0; }
    }
    out.potAt[age + 1] = Math.round(pot);
  }
  out.left = Math.max(0, Math.round(pot));
  return out;
}
const ageExact = (dob, iso) => (Date.parse(iso) - Date.parse(dob)) / YEAR;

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
      const tfcOn = a.pension?.tfc !== false && !plan.noTfc;
      if (plan.tfc === 'upfront' && tfcOn) { lump = Math.min(Math.round(atStart / 4), tfcLeft0); tfcLeft0 -= lump; }
      const rest = atStart - lump;
      const years = Math.max(1, Math.round((Date.parse(end) - Date.parse(from)) / YEAR));
      const r = realRate(p.growth, plan.inflation, p.charge);
      const perYear = Math.round(r === 0 ? rest / years : (rest * r) / (1 - Math.pow(1 + r, -years)) / (1 + r)); // taken at the start of each year
      return { a, from, p, atStart, lump, rest, years, r, perYear, total: perYear * years, tfcOn, take: takeOf(a, plan.takeOverride?.[a.id]) };
    });
  // each pot's own plan: drawdown (with any phases), an annuity, or both
  const tfcBox = { left: tfcLeft0 };
  for (const x of pots) {
    x.sim = simulatePot(x, plan, dob, tfcBox);
    const ages = Object.keys({ ...x.sim.draw, ...x.sim.ann }).map(Number).sort((m, n) => m - n);
    const full = ages.find((g) => g > Math.floor(ageExact(dob, x.from))) ?? ages[0];
    x.perYear = full != null ? (x.sim.draw[full] || 0) + (x.sim.ann[full] || 0) : 0;
    x.label = takeLabel(x.take, plan.untilAge);
  }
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
  let tfcLeft = tfcBox.left;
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
    const annuity = pots.reduce((s, x) => s + (x.sim.ann[age] || 0), 0);
    let fromPots = pots.reduce((s, x) => s + (x.sim.draw[age] || 0) + (x.sim.ann[age] || 0), 0), taxFree = 0;
    if (plan.tfc === 'each' && tfcLeft > 0) {
      const eligible = pots.filter((x) => x.tfcOn).reduce((s, x) => s + (x.sim.draw[age] || 0), 0);
      taxFree = Math.min(Math.round(eligible / 4), tfcLeft); tfcLeft -= taxFree;
    }
    const taxable = state + db + fromPots - taxFree;
    const tax = Math.round(estimateTax(taxYearOf(today), { other: taxable, scot: !!L.settings?.scottish }).other.tax || 0);
    // what the tax-free quarter saves this year: the tax if that part were taxed too
    const taxSaved = taxFree ? Math.round(estimateTax(taxYearOf(today), { other: taxable + taxFree, scot: !!L.settings?.scottish }).other.tax || 0) - tax : 0;
    const potLump = pots.reduce((s, x) => s + (x.sim.lump[age] || 0), 0);
    const potsLeft = pots.reduce((s, x) => s + (x.sim.potAt[age + 1] ?? 0), 0);
    const nominal = Math.pow(1 + plan.inflation / 100, Math.max(0, (Date.parse(d0) - Date.parse(today)) / YEAR));
    rows.push({ nominal, age, from: d0, state, db, pots: fromPots - taxFree, annuity, taxFree, lump: potLump + dbLump, gross: state + db + fromPots, tax, taxSaved, net: state + db + fromPots - tax, potsLeft });
  }
  const first = rows[0], full = rows.find((x) => x.state > 0 && rows.indexOf(x) > 0 && x.state === Math.max(...rows.map((y) => y.state)));
  const leftAtEnd = pots.reduce((s, x) => s + x.sim.left, 0);
  // how the tax-free allowance is used in this plan: lump sums, or a quarter of each payment
  const freeRows = rows.filter((r) => r.taxFree > 0);
  const tfcUse = {
    lumps: rows.reduce((s, r) => s + (r.lump || 0), 0), withPayments: rows.reduce((s, r) => s + r.taxFree, 0),
    fromAge: freeRows[0]?.age ?? null, toAge: freeRows.length ? freeRows[freeRows.length - 1].age : null,
    perYear: freeRows.length ? Math.round(freeRows.reduce((s, r) => s + r.taxFree, 0) / freeRows.length) : 0,
    unused: Math.max(0, tfcLeft), allowanceLeft: tfcInfo.left,
  };
  const runsOut = pots.filter((x) => x.sim.runsOut).map((x) => ({ a: x.a, age: x.sim.runsOut }));
  return { plan, retire, start, pots, potAtRetire, lump, drawPerYear: Math.round(draw), finals, states, rows, first, full, realRate: r, leftAtEnd, runsOut, tfcUse };
}

// Ways of taking one pot, side by side: your plan, all drawdown, all annuity, half and half, and a bridge to the State Pension
export function compareTake(L, today, dob, id, draft = null) {
  const a = accountById(L, id); if (!a) return null;
  const base = incomePlan(L, today, dob);
  if (base.needDob) return null;
  const x = base.pots.find((p) => p.a.id === id); if (!x) return null;
  const startAge = Math.floor(ageExact(dob, x.from));
  const spaAge = base.states.length ? Math.floor(ageExact(dob, base.states[0].from)) : 67;
  const variants = [
    [draft ? 'Your changes' : 'Your plan', draft],
    ['All drawdown, level', { mode: 'drawdown', phases: [] }],
    ['All annuity, level', { mode: 'annuity', annuityType: 'level', annuityAge: startAge, annuityRate: null }],
    ['All annuity, rising with inflation', { mode: 'annuity', annuityType: 'rpi', annuityAge: startAge, annuityRate: null }],
    ['Half annuity, half drawdown', { mode: 'mix', annuityPct: 50, annuityType: 'level', annuityAge: startAge, annuityRate: null, phases: [] }],
  ];
  if (spaAge > startAge) variants.push([`6% a year until ${spaAge}, then level`, { mode: 'drawdown', phases: [{ from: startAge, to: spaAge, kind: 'pct', value: 6 }] }]);
  const at = (P, age) => P.rows.find((r) => r.age === age);
  const potOnly = (P, age) => { const y = P.pots.find((p) => p.a.id === id); return y ? (y.sim.draw[age] || 0) + (y.sim.ann[age] || 0) : 0; };
  const ages = [...new Set([startAge + 1, spaAge, 75, 85].filter((g) => g < base.plan.untilAge))].sort((m, n) => m - n);
  return { a, startAge, spaAge, ages, untilAge: base.plan.untilAge, rows: variants.map(([name, take]) => {
    const P = take ? incomePlan(L, today, dob, { takeOverride: { [id]: take } }) : base;
    if (P.needDob) return null;
    const y = P.pots.find((p) => p.a.id === id);
    const total = Object.values(y.sim.draw).reduce((s, v) => s + v, 0) + Object.values(y.sim.ann).reduce((s, v) => s + v, 0) + Object.values(y.sim.lump).reduce((s, v) => s + v, 0);
    // This pot's own figures. Its tax is the extra tax you pay because of it: the tax on all your
    // income each year, less the tax you'd pay on your other income without this pot.
    let potGross = 0, potTax = 0, potTaxFree = 0;
    for (const r of P.rows) {
      const draw = y.sim.draw[r.age] || 0, ann = y.sim.ann[r.age] || 0, lump = y.sim.lump[r.age] || 0;
      const free = P.plan.tfc === 'each' && y.tfcOn ? Math.min(Math.round(draw / 4), r.taxFree) : 0;
      const taxableOther = Math.max(0, r.gross - r.taxFree - (draw + ann - free));
      const without = Math.round(estimateTax(taxYearOf(today), { other: taxableOther, scot: !!L.settings?.scottish }).other.tax || 0);
      potGross += draw + ann + lump; potTaxFree += free + lump; potTax += Math.max(0, r.tax - without);
    }
    return { name, mine: !take || take === draft, take: take || y.take, label: y.label, income: ages.map((g) => potOnly(P, g)), totalIncome: ages.map((g) => at(P, g)?.gross || 0), total, left: y.sim.left, runsOut: y.sim.runsOut, rate: y.sim.rate, potGross, potTax, potTaxFree, potNet: potGross - potTax, taxRate: potGross ? potTax / potGross : 0, sim: y.sim };
  }) };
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

// What tax-free cash is worth: total tax and money kept to the end of the plan with no lump sum,
// with a lump sum at the start, and with no tax-free cash at all. Income tax only: there is no
// National Insurance on pension income.
export function tfcValue(L, today, dob) {
  const run = (o) => {
    const P = incomePlan(L, today, dob, o);
    if (P.needDob) return null;
    const tax = P.rows.reduce((s, r) => s + r.tax, 0), lumps = P.rows.reduce((s, r) => s + (r.lump || 0), 0);
    return { tax, kept: P.rows.reduce((s, r) => s + r.net, 0) + lumps, lumps, gross: P.rows.reduce((s, r) => s + r.gross, 0) + lumps, P };
  };
  const each = run({ tfc: 'each' }), upfront = run({ tfc: 'upfront' }), none = run({ noTfc: true, tfc: 'upfront' });
  if (!each) return null;
  const db = each.P.finals.reduce((s, x) => s + (x.lump || 0), 0);
  return { each, upfront, none, savedEach: none.tax - each.tax, savedUpfront: none.tax - upfront.tax, dbLump: db, mode: planSettings(L).tfc };
}
