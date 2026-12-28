// Income target: what you want each month after tax, rising with inflation, against what your
// pensions and accounts pay year by year. Everything is in the pounds of each year: pots grow by
// their own growth less charges, and you take a % of each pot's value each year, so a pot taking
// less than it grows keeps growing.
import { taxYearOf, toBase, currencyOf } from './ledger.js';
import { valueOf } from './invest.js';
import { estimateTax } from './tax.js';
import { pensionAccounts, kindOf } from './pension.js';
import { incomePlan, planSettings, monthlyIn, potGrowthRate, taxFreeCash } from './retire.js';

const YEAR = 365.25 * 86400000;
const addYears = (iso, n) => { const [y, m, d] = iso.split('-').map(Number); return new Date(Date.UTC(y + n, m - 1, d)).toISOString().slice(0, 10); };
const addMonths = (iso, n) => { const [y, m, d] = iso.split('-').map(Number); return new Date(Date.UTC(y, m - 1 + n, d)).toISOString().slice(0, 10); };

export const DEFAULT_TARGET = { monthly: 450000, fromAge: null, sources: {} };
export const targetSettings = (L) => ({ ...DEFAULT_TARGET, ...(L.settings?.penTarget || {}) });
export const TOPUP_TYPES = ['isa', 'investment', 'savings', 'cash'];
const num = (v) => (v === '' || v == null || !isFinite(+v) ? null : +v);

// The pots and accounts that can pay you, with your choices filled in
export function targetSources(L, cfg = targetSettings(L), plan = planSettings(L)) {
  const pots = pensionAccounts(L).filter((a) => kindOf(a) === 'dc');
  const accts = L.accounts.filter((a) => !a.closed && TOPUP_TYPES.includes(a.type));
  return [...pots.map((a) => ({ a, kind: 'pot' })), ...accts.map((a) => ({ a, kind: 'account' }))].map((x) => {
    const c = cfg.sources?.[x.a.id] || {}, p = x.a.pension || {}, pot = x.kind === 'pot';
    return {
      ...x, id: x.a.id,
      pct: num(c.pct) ?? 0,                       // % of the value taken each year
      fromAge: num(c.fromAge), toAge: num(c.toAge),
      growth: pot ? potGrowthRate(x.a, plan) : num(c.growth) ?? (['isa', 'investment'].includes(x.a.type) ? plan.growth : 3),
      charge: pot ? num(p.charge) ?? 0 : num(c.charge) ?? 0,
      charge2: pot ? num(p.charge2) : num(c.charge2),
      chargeFrom: (pot ? p.chargeFrom : c.chargeFrom) || null,
      tfc: pot && p.tfc !== false,
    };
  });
}
export const chargeOn = (s, iso) => (s.charge2 != null && s.chargeFrom && iso >= s.chargeFrom ? s.charge2 : s.charge);

export function targetPlan(L, today, dob, override = {}) {
  const plan = planSettings(L), cfg = { ...targetSettings(L), ...override };
  if (!dob || /^\d{4}$/.test(String(dob))) return { needDob: true };
  const P = incomePlan(L, today, dob);
  if (P.needDob) return { needDob: true };
  const ageNow = Math.floor((Date.parse(today) - Date.parse(dob)) / YEAR);
  const fromAge = Math.max(ageNow, num(cfg.fromAge) ?? plan.retireAge);
  const infl = plan.inflation / 100;
  const yearsFrom = (iso) => Math.max(0, (Date.parse(iso) - Date.parse(today)) / YEAR);
  const priceAt = (iso) => Math.pow(1 + infl, yearsFrom(iso));
  // tax with today's bands, assumed to rise with prices
  const ty = taxYearOf(today);
  const taxOn = (taxable, k) => Math.round((estimateTax(ty, { other: Math.max(0, taxable / k) }).other.tax || 0) * k);
  const srcs = targetSources(L, cfg, plan);
  const used = (s) => s.pct > 0;
  const start = addYears(dob, fromAge) > today ? addYears(dob, fromAge) : today;
  // each balance when your income starts, with growth less charges and any payments in
  const months = Math.max(0, Math.round((Date.parse(start) - Date.parse(today)) / (YEAR / 12)));
  for (const s of srcs) {
    let v = toBase(L, valueOf(L, s.id, today), currencyOf(L, s.id));
    const pay = s.kind === 'pot' && s.a.pension?.status === 'active' ? monthlyIn(L, s.id, today) : 0;
    for (let i = 0; i < months; i++) v = v * Math.pow(1 + (s.growth - chargeOn(s, addMonths(today, i))) / 100, 1 / 12) + pay;
    s.now = toBase(L, valueOf(L, s.id, today), currencyOf(L, s.id));
    s.start = Math.round(v); s.bal = s.start; s.charges = 0; s.growthTotal = 0; s.taken = 0; s.runsOut = null; s.tfcEnds = null; s.freeTotal = 0;
  }
  const tfcInfo = taxFreeCash(L, today);
  let tfcLeft = tfcInfo.left; // the lump sum allowance is a fixed amount, not raised with prices
  const rows = [];
  for (let age = fromAge; age < plan.untilAge; age++) {
    const d0 = addYears(dob, age), k = priceAt(d0);
    const r0 = P.rows.find((r) => r.age === age);
    const state = Math.round((r0?.state || 0) * (r0?.nominal || k)), db = Math.round((r0?.db || 0) * (r0?.nominal || k));
    let cash = state + db, taxable = state + db;
    const per = {}, open = {};
    for (const s of srcs) open[s.id] = s.bal;
    for (const s of srcs) {
      if (!used(s) || s.bal <= 0 || (s.fromAge != null && age < s.fromAge) || (s.toAge != null && age >= s.toAge)) continue;
      const x = Math.round(s.bal * s.pct / 100);
      const free = s.kind !== 'pot' ? x : s.tfc ? Math.min(Math.round(x / 4), tfcLeft) : 0;
      if (s.kind === 'pot') { tfcLeft -= free; taxable += x - free; if (s.tfc && free < Math.round(x / 4) - 1 && s.tfcEnds == null) s.tfcEnds = age; }
      cash += x; s.bal -= x; s.taken += x;
      per[s.id] = { cash: x, free }; s.freeTotal += free;
    }
    const tax = taxOn(taxable, k), net = cash - tax, target = Math.round(cfg.monthly * 12 * k);
    // each part after tax: the tax is shared in proportion to what's taxed
    const taxedPart = (id) => (id === 'state' ? state : id === 'db' ? db : per[id].cash - per[id].free);
    const after = {};
    for (const id of ['state', 'db', ...Object.keys(per)]) { const g = id === 'state' ? state : id === 'db' ? db : per[id].cash; if (g) after[id] = Math.round(g - (taxable > 0 ? tax * taxedPart(id) / taxable : 0)); }
    // what's left grows for the year, less charges
    const bal = {}, grew = {}, charges = {};
    for (const s of srcs) {
      const c = chargeOn(s, d0);
      grew[s.id] = Math.round(s.bal * s.growth / 100); charges[s.id] = Math.round(s.bal * c / 100);
      s.bal += grew[s.id] - charges[s.id]; s.charges += charges[s.id]; s.growthTotal += grew[s.id];
      if (s.bal < 100 && per[s.id] && s.runsOut == null) { s.runsOut = age + 1; s.bal = 0; }
      bal[s.id] = s.bal;
    }
    rows.push({ age, year: +d0.slice(0, 4), from: d0, k, state, db, per, open, after, cash, taxable, tax, net, target, diff: net - target, bal, grew, charges });
  }
  // how much more a year, before tax, the first pot you use would need to pay to meet the target in the first year
  const f = rows[0], lead = srcs.find((s) => used(s) && s.kind === 'pot') || srcs.find((s) => s.kind === 'pot');
  let hint = null;
  if (f && f.diff < -1200 && lead && f.open[lead.id] > 0) {
    const bal0 = f.open[lead.id], took = f.per[lead.id]?.cash || 0;
    const netWith = (extra) => f.cash + extra - taxOn(f.taxable + extra * (lead.tfc ? 0.75 : 1), f.k);
    let lo = 0, hi = bal0 - took;
    if (netWith(hi) >= f.target) { for (let i = 0; i < 40; i++) { const m = (lo + hi) / 2; if (netWith(m) >= f.target) hi = m; else lo = m; } hint = { s: lead, pct: Math.ceil((took + hi) / bal0 * 1000) / 10 }; }
  }
  const short = rows.filter((r) => r.diff < -1200);
  return {
    plan, cfg, fromAge, start, rows, srcs, tfcAllowance: tfcInfo.left, short, firstShort: short[0] || null, hint,
    tax: rows.reduce((t, r) => t + r.tax, 0), charges: srcs.reduce((t, s) => t + s.charges, 0),
    finals: P.finals, states: P.states, untilAge: plan.untilAge, inflation: plan.inflation,
  };
}
