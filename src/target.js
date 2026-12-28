// Income target: what you want each month after tax, met year by year in today's money (so it
// rises with inflation). Guaranteed income (final salary, State Pension) comes first; the pots and
// accounts you choose fill the rest, in your order, or pay a set amount. When the State Pension
// starts, the top-up falls by the same amount.
import { accountById, taxYearOf, toBase, currencyOf } from './ledger.js';
import { valueOf } from './invest.js';
import { estimateTax } from './tax.js';
import { pensionAccounts, kindOf } from './pension.js';
import { incomePlan, planSettings, monthlyIn, potGrowthRate, taxFreeCash } from './retire.js';

const YEAR = 365.25 * 86400000;
const addYears = (iso, n) => { const [y, m, d] = iso.split('-').map(Number); return new Date(Date.UTC(y + n, m - 1, d)).toISOString().slice(0, 10); };
const addMonths = (iso, n) => { const [y, m, d] = iso.split('-').map(Number); return new Date(Date.UTC(y, m - 1 + n, d)).toISOString().slice(0, 10); };

export const DEFAULT_TARGET = { monthly: 450000, fromAge: null, sources: {}, order: [] };
export const targetSettings = (L) => ({ ...DEFAULT_TARGET, ...(L.settings?.penTarget || {}) });
export const TOPUP_TYPES = ['isa', 'investment', 'savings', 'cash'];
export const USES = { fill: 'Fill the gap', fixed: 'A set amount', off: "Don't use" };
export const METHODS = {
  phased: 'A slice each year, a quarter tax-free',
  upfront: 'Tax-free cash first, then taxed income',
};
const num = (v) => (v === '' || v == null || !isFinite(+v) ? null : +v);

// The pots and accounts that can top up your income, with your choices filled in
export function targetSources(L, cfg = targetSettings(L), plan = planSettings(L)) {
  const pots = pensionAccounts(L).filter((a) => kindOf(a) === 'dc');
  const accts = L.accounts.filter((a) => !a.closed && TOPUP_TYPES.includes(a.type));
  const list = [...pots.map((a) => ({ a, kind: 'pot' })), ...accts.map((a) => ({ a, kind: 'account' }))].map((x) => {
    const c = cfg.sources?.[x.a.id] || {}, p = x.a.pension || {};
    const pot = x.kind === 'pot';
    return {
      ...x, id: x.a.id,
      use: c.use || (pot ? 'fill' : 'off'),
      method: pot ? c.method || 'phased' : null,
      amount: num(c.amount) ?? 0,
      fromAge: num(c.fromAge), toAge: num(c.toAge),
      growth: pot ? potGrowthRate(x.a, plan) : num(c.growth) ?? (['isa', 'investment'].includes(x.a.type) ? plan.growth : 3),
      charge: pot ? num(p.charge) ?? 0 : num(c.charge) ?? 0,
      charge2: pot ? num(p.charge2) : num(c.charge2),
      chargeFrom: (pot ? p.chargeFrom : c.chargeFrom) || null,
    };
  });
  const order = cfg.order || [];
  const rank = (s) => { const i = order.indexOf(s.id); return i < 0 ? 1000 + (s.kind === 'pot' ? 0 : 500) : i; };
  return list.sort((x, y) => rank(x) - rank(y));
}
export const chargeOn = (s, iso) => (s.charge2 != null && s.chargeFrom && iso >= s.chargeFrom ? s.charge2 : s.charge);

export function targetPlan(L, today, dob, override = {}) {
  const plan = planSettings(L), cfg = { ...targetSettings(L), ...override };
  if (!dob || /^\d{4}$/.test(String(dob))) return { needDob: true };
  const P = incomePlan(L, today, dob);
  if (P.needDob) return { needDob: true };
  const ageNow = Math.floor((Date.parse(today) - Date.parse(dob)) / YEAR);
  const fromAge = Math.max(ageNow, num(cfg.fromAge) ?? plan.retireAge);
  const startDate = addYears(dob, fromAge) > today ? addYears(dob, fromAge) : today;
  const infl = plan.inflation / 100;
  const ty = taxYearOf(today);
  const taxOn = (taxable) => Math.round(estimateTax(ty, { other: Math.max(0, taxable) }).other.tax || 0);
  const srcs = targetSources(L, cfg, plan);
  // each balance at the start, in today's money: growth less charges, less inflation, plus payments in
  const months = Math.max(0, Math.round((Date.parse(startDate) - Date.parse(today)) / (YEAR / 12)));
  for (const s of srcs) {
    let v = toBase(L, valueOf(L, s.id, today), currencyOf(L, s.id));
    const pay = s.kind === 'pot' && s.a.pension?.status === 'active' ? monthlyIn(L, s.id, today) : 0;
    for (let i = 0; i < months; i++) {
      const r = Math.pow((1 + (s.growth - chargeOn(s, addMonths(today, i))) / 100) / (1 + infl), 1 / 12) - 1;
      v = v * (1 + r) + pay;
    }
    s.start = Math.round(v); s.bal = s.start; s.lump = 0; s.charges = 0; s.runsOut = null;
  }
  // tax-free cash: a quarter of each slice, or a quarter at the start, up to what's left of the allowance
  let tfcLeft = taxFreeCash(L, today).left;
  for (const s of srcs) {
    if (s.kind !== 'pot' || s.use === 'off' || s.method !== 'upfront' || s.a.pension?.tfc === false) continue;
    s.lump = Math.min(Math.round(s.bal / 4), tfcLeft); tfcLeft -= s.lump; s.bal -= s.lump;
  }
  const dbLumpAt = (d0, d1) => P.finals.reduce((t, x) => t + (x.from && x.from >= d0 && x.from < d1 ? x.lump || 0 : 0), 0);
  const target = Math.round(cfg.monthly * 12);
  const rows = [];
  for (let age = fromAge; age < plan.untilAge; age++) {
    const d0 = addYears(dob, age), d1 = addYears(dob, age + 1);
    const r0 = P.rows.find((r) => r.age === age);
    const state = r0?.state || 0, db = r0?.db || 0;
    let cash = state + db, taxable = state + db;
    const per = {};
    const inRange = (s) => s.use !== 'off' && (s.fromAge == null || age >= s.fromAge) && (s.toAge == null || age < s.toAge) && s.bal > 0;
    const freeOf = (s, x, left) => (s.kind !== 'pot' ? x : s.method === 'phased' && s.a.pension?.tfc !== false ? Math.min(Math.round(x / 4), left) : 0);
    const take = (s, x) => {
      x = Math.round(Math.min(x, s.bal)); if (x <= 0) return;
      const f = freeOf(s, x, tfcLeft);
      if (s.kind === 'pot') { tfcLeft -= f; taxable += x - f; }
      s.bal -= x; cash += x;
      per[s.id] = { cash: (per[s.id]?.cash || 0) + x, free: (per[s.id]?.free || 0) + f };
    };
    for (const s of srcs) if (s.use === 'fixed' && inRange(s)) take(s, s.amount);
    for (const s of srcs) {
      if (s.use !== 'fill' || !inRange(s)) continue;
      if (cash - taxOn(taxable) >= target) break;
      const netWith = (x) => { const f = freeOf(s, x, tfcLeft); return cash + x - taxOn(taxable + (s.kind === 'pot' ? x - f : 0)); };
      let x = s.bal;
      if (netWith(x) > target) { let lo = 0, hi = s.bal; for (let i = 0; i < 40 && hi - lo > 50; i++) { const m = (lo + hi) / 2; if (netWith(m) >= target) hi = m; else lo = m; } x = Math.ceil(hi); }
      take(s, x);
    }
    const tax = taxOn(taxable), net = cash - tax;
    // the share of the tax each source causes, so each part of the chart is after tax
    const taxedPart = (id) => (id === 'state' ? state : id === 'db' ? db : (per[id]?.cash || 0) - (per[id]?.free || 0));
    const netOf = (id, gross) => Math.round(gross - (taxable > 0 ? tax * taxedPart(id) / taxable : 0));
    const after = { state: netOf('state', state), db: netOf('db', db) };
    for (const id of Object.keys(per)) after[id] = netOf(id, per[id].cash);
    // the year's charges and growth on what's left
    const bal = {}, charges = {};
    for (const s of srcs) {
      const c = chargeOn(s, d0);
      charges[s.id] = Math.round(s.bal * c / 100); s.charges += charges[s.id];
      s.bal = Math.round(s.bal * (1 + (s.growth - c) / 100) / (1 + infl));
      if (s.bal < 100 && s.runsOut == null && per[s.id]) { s.runsOut = age + 1; s.bal = 0; }
      bal[s.id] = s.bal;
    }
    const nominal = Math.pow(1 + infl, Math.max(0, (Date.parse(d0) - Date.parse(today)) / YEAR));
    rows.push({ age, from: d0, state, db, dbLump: dbLumpAt(d0, d1), per, after, cash, taxable, tax, net, target, gap: Math.max(0, target - net), extra: Math.max(0, net - target), bal, charges, nominal });
  }
  const short = rows.filter((r) => r.gap > 1200);
  const firstFill = rows.find((r) => Object.keys(r.per).length);
  return {
    plan, cfg, fromAge, startDate, target, rows, srcs, short, firstShort: short[0] || null,
    tax: rows.reduce((t, r) => t + r.tax, 0), left: srcs.reduce((t, s) => t + s.bal, 0),
    charges: srcs.reduce((t, s) => t + s.charges, 0), lumps: srcs.reduce((t, s) => t + s.lump, 0),
    finals: P.finals, states: P.states, untilAge: plan.untilAge, firstFill,
  };
}
