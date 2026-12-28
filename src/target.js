// Income target, tax year by tax year: what you want each month after tax (rising with prices)
// against what your pensions, pots, ISAs and savings pay. Everything is in the pounds of each year.
// Final salary pensions and the State Pension come first; then each pot or account does what you
// choose: leave it invested, take its interest, take a % or a set amount, or fill the gap to the
// target while keeping your income below the 40% band. Savings interest is taxed each year.
import { taxYearOf, toBase, currencyOf } from './ledger.js';
import { valueOf } from './invest.js';
import { estimateTax, taxRates } from './tax.js';
import { pensionAccounts, kindOf } from './pension.js';
import { incomePlan, planSettings, monthlyIn, potGrowthRate, taxFreeCash } from './retire.js';

const YEAR = 365.25 * 86400000;
const addMonths = (iso, n) => { const [y, m, d] = iso.split('-').map(Number); return new Date(Date.UTC(y, m - 1 + n, Math.min(d, 28))).toISOString().slice(0, 10); };
const yearsBetween = (a, b) => (Date.parse(b) - Date.parse(a)) / YEAR;
export const tyLabel = (y) => `${y}/${String((y + 1) % 100).padStart(2, '0')}`;
export const BANDS_FROZEN_TO = 2030; // tax year 2030/31 is the last with frozen thresholds
export const ISA_LIMIT = 2000000;

export const DEFAULT_TARGET = { monthly: 450000, start: null, sources: {} };
export const targetSettings = (L) => ({ ...DEFAULT_TARGET, ...(L.settings?.penTarget || {}) });
export const TOPUP_TYPES = ['isa', 'investment', 'savings', 'cash'];
export const MODES = {
  pot: { off: 'Leave invested', fill: 'Fill the gap, staying under 40%', pct: '% of the pot a year', amount: '£ a year' },
  account: { off: 'Leave it', interest: 'Take the interest only', fill: 'Fill the gap', pct: '% a year', amount: '£ a year' },
};
const num = (v) => (v === '' || v == null || !isFinite(+v) ? null : +v);
const taxedSavings = (a) => ['savings', 'cash'].includes(a.type); // interest taxed each year (not ISAs)

// The pots and accounts, with your choices filled in
export function targetSources(L, cfg = targetSettings(L), plan = planSettings(L)) {
  const pots = pensionAccounts(L).filter((a) => kindOf(a) === 'dc');
  const accts = L.accounts.filter((a) => !a.closed && TOPUP_TYPES.includes(a.type));
  const biggest = pots.slice().sort((x, y) => valueOf(L, y.id) - valueOf(L, x.id))[0];
  return [...pots.map((a) => ({ a, kind: 'pot' })), ...accts.map((a) => ({ a, kind: 'account' }))].map((x) => {
    const c = cfg.sources?.[x.a.id] || {}, p = x.a.pension || {}, pot = x.kind === 'pot';
    // earlier versions stored only a %
    const mode = c.mode || (num(c.pct) ? 'pct' : x.a === biggest ? 'fill' : 'off');
    return {
      ...x, id: x.a.id, mode,
      pct: num(c.pct) ?? 0, amount: num(c.amount) ?? 0,
      growth: pot ? potGrowthRate(x.a, plan) : num(c.growth) ?? (['isa', 'investment'].includes(x.a.type) ? plan.growth : 3),
      charge: pot ? num(p.charge) ?? 0 : num(c.charge) ?? 0,
      charge2: pot ? num(p.charge2) : num(c.charge2),
      chargeFrom: (pot ? p.chargeFrom : c.chargeFrom) || null,
      tfc: pot && p.tfc !== false,
      topUp: x.a.type === 'isa' ? { amount: num(c.topUp?.amount) ?? 0, from: c.topUp?.from || null } : null,
      taxed: taxedSavings(x.a),
    };
  });
}
export const chargeOn = (s, iso) => (s.charge2 != null && s.chargeFrom && iso >= s.chargeFrom ? s.charge2 : s.charge);

// Income tax for a tax year: that year's rates, thresholds frozen to 2030/31 and rising with prices after
export function taxFor(y, other, savings, infl) {
  const k = y > BANDS_FROZEN_TO ? Math.pow(1 + infl, y - BANDS_FROZEN_TO) : 1;
  const t = estimateTax(y, { other: Math.max(0, other) / k, savings: Math.max(0, savings) / k });
  const R = taxRates(y);
  const limit = (R.personalAllowance + R.basicBand) * k;
  return { tax: Math.round(((t.other.tax || 0) + (t.savings.tax || 0)) * k), limit, over: Math.max(0, other + savings - limit) };
}

export function targetPlan(L, today, dob, override = {}) {
  const plan = planSettings(L), cfg = { ...targetSettings(L), ...override };
  if (!dob || /^\d{4}$/.test(String(dob))) return { needDob: true };
  const P = incomePlan(L, today, dob);
  if (P.needDob) return { needDob: true };
  const infl = plan.inflation / 100;
  const priceAt = (iso) => Math.pow(1 + infl, Math.max(0, yearsBetween(today, iso)));
  // when your income starts: your choice, else the first final salary pension, else your retirement date
  const firstDb = P.finals.filter((x) => x.amount && x.from).map((x) => x.from).sort()[0];
  let start = cfg.start || (firstDb && firstDb > today ? firstDb : P.retire > today ? P.retire : today);
  if (start < today) start = today;
  const y0 = taxYearOf(start);
  const ageAt = (iso) => Math.floor(yearsBetween(dob, iso));
  const endYear = taxYearOf(new Date(Date.parse(dob) + plan.untilAge * YEAR).toISOString().slice(0, 10));
  // guaranteed income, month by month: a final salary pension at its amount from its start date,
  // the State Pension from today's figure; each rises by its own yearly increase
  const streams = [
    ...P.finals.filter((x) => x.amount && x.from).map((x) => ({ id: 'db', from: x.from, base: x.amount, at: x.from, inc: x.inc })),
    ...P.states.filter((x) => x.amount && x.from).map((x) => ({ id: 'state', from: x.from, base: x.amount, at: today, inc: x.inc })),
  ];
  const monthOf = (st, iso) => (iso < st.from ? 0 : (st.base / 12) * Math.pow(1 + st.inc / 100, Math.max(0, yearsBetween(st.at, iso))));
  const srcs = targetSources(L, cfg, plan);
  // every balance at the start, grown month by month from today, with any payments in
  const months = Math.max(0, Math.round(yearsBetween(today, start) * 12));
  for (const s of srcs) {
    let v = toBase(L, valueOf(L, s.id, today), currencyOf(L, s.id));
    s.now = v;
    const pay = s.kind === 'pot' && s.a.pension?.status === 'active' ? monthlyIn(L, s.id, today) : 0;
    for (let i = 0; i < months; i++) v = v * Math.pow(1 + (s.growth - chargeOn(s, addMonths(today, i))) / 100, 1 / 12) + pay;
    Object.assign(s, { start: Math.round(v), bal: Math.round(v), charges: 0, growthTotal: 0, taken: 0, freeTotal: 0, runsOut: null, tfcEnds: null, capped: false });
  }
  const tfcAllowance = taxFreeCash(L, today).left; // a fixed sum, not raised with prices
  let tfcLeft = tfcAllowance;
  const rows = [];
  for (let y = y0; y <= endYear; y++) {
    const tyStart = `${y}-04-06`;
    const from = y === y0 ? start : tyStart;
    const next = `${y + 1}-04-06`;
    const frac = Math.min(1, Math.max(0, (Date.parse(next) - Date.parse(from)) / (Date.parse(next) - Date.parse(tyStart))));
    // guaranteed income for the months paid in this tax year
    let state = 0, db = 0;
    for (let i = 0; i < 12; i++) {
      const d = addMonths(tyStart, i);
      if (d < from) continue;
      for (const st of streams) { const v = monthOf(st, d); if (st.id === 'db') db += v; else state += v; }
    }
    state = Math.round(state); db = Math.round(db);
    const target = Math.round(cfg.monthly * 12 * priceAt(tyStart) * frac);
    // ISA top-ups each April, from a savings account, within the yearly ISA allowance
    let isaIn = 0;
    const moves = [];
    if (y > taxYearOf(today)) for (const s of srcs) {
      if (!s.topUp?.amount || !s.topUp.from) continue;
      const src = srcs.find((x) => x.id === s.topUp.from); if (!src) continue;
      const amt = Math.min(Math.round(s.topUp.amount), src.bal, ISA_LIMIT - isaIn);
      if (amt > 0) { src.bal -= amt; s.bal += amt; isaIn += amt; moves.push({ from: src.id, to: s.id, amount: amt }); }
    }
    // this year's interest or growth; savings interest is taxable whether you take it or not
    const interest = {};
    for (const s of srcs) interest[s.id] = Math.round(s.bal * s.growth / 100 * frac);
    const savingsIncome = srcs.filter((s) => s.taxed).reduce((t, s) => t + interest[s.id], 0);
    let cash = state + db, other = state + db;
    const per = {}, open = {};
    for (const s of srcs) open[s.id] = s.bal;
    const take = (s, x, interestOnly = false) => {
      x = Math.round(Math.min(x, interestOnly ? interest[s.id] : s.bal)); if (x <= 0) return;
      const free = s.kind !== 'pot' ? x : s.tfc ? Math.min(Math.round(x / 4), tfcLeft) : 0;
      if (s.kind === 'pot') {
        if (s.tfc && free < Math.round(x / 4) - 1 && s.tfcEnds == null) s.tfcEnds = y;
        tfcLeft -= free; other += x - free;
      }
      cash += x; s.taken += x; s.freeTotal += free;
      if (!interestOnly) s.bal -= x;
      per[s.id] = { cash: x, free, interestOnly };
    };
    const live = (s) => s.mode !== 'off' && s.bal > 0;
    for (const s of srcs) {
      if (!live(s)) continue;
      if (s.mode === 'interest') take(s, interest[s.id], true);
      else if (s.mode === 'pct') take(s, s.bal * s.pct / 100 * frac);
      else if (s.mode === 'amount') take(s, s.amount * priceAt(tyStart) * frac);
    }
    // fill the gap in the order shown; a pot stops before your income reaches the 40% band
    for (const s of srcs) {
      if (s.mode !== 'fill' || !live(s)) continue;
      const netOf = (extra) => {
        const f = s.kind === 'pot' && s.tfc ? Math.min(extra / 4, tfcLeft) : s.kind === 'pot' ? 0 : extra;
        return cash + extra - taxFor(y, other + (s.kind === 'pot' ? extra - f : 0), savingsIncome, infl).tax;
      };
      if (netOf(0) >= target) continue;
      let hi = s.bal;
      if (s.kind === 'pot') {
        const room = Math.max(0, taxFor(y, other, savingsIncome, infl).limit - other - savingsIncome);
        hi = Math.min(hi, s.tfc ? Math.min(room / 0.75, room + tfcLeft) : room);
      }
      let x = hi;
      if (netOf(hi) > target) { let lo = 0; for (let i = 0; i < 40 && hi - lo > 50; i++) { const m = (lo + hi) / 2; if (netOf(m) >= target) hi = m; else lo = m; } x = Math.ceil(hi); }
      if (s.kind === 'pot' && netOf(x) < target - 1200) s.capped = true;
      take(s, x);
    }
    const t = taxFor(y, other, savingsIncome, infl);
    const net = cash - t.tax;
    // each part after tax, sharing the tax in proportion to what's taxed
    const taxedOf = (id) => (id === 'state' ? state : id === 'db' ? db : per[id].cash - per[id].free);
    const after = {};
    const taxedSum = state + db + Object.keys(per).reduce((a, id) => a + taxedOf(id), 0);
    for (const id of ['state', 'db', ...Object.keys(per)]) {
      const g = id === 'state' ? state : id === 'db' ? db : per[id].cash;
      if (g) after[id] = g - (taxedSum > 0 ? t.tax * taxedOf(id) / taxedSum : 0);
    }
    // the parts add up to what you get after tax (tax on savings interest you leave in is shared too)
    const sumAfter = Object.values(after).reduce((a, v) => a + v, 0);
    for (const id of Object.keys(after)) after[id] = Math.round(sumAfter > 0 ? after[id] * net / sumAfter : 0);
    // the year's growth and charges on what's left (interest taken is paid out, not added)
    const bal = {};
    for (const s of srcs) {
      const c = chargeOn(s, tyStart);
      const grew = per[s.id]?.interestOnly ? 0 : interest[s.id];
      const ch = Math.round(s.bal * c / 100 * frac);
      s.bal += grew - ch; s.charges += ch; s.growthTotal += per[s.id]?.interestOnly ? per[s.id].cash : grew;
      if (s.bal < 100 && per[s.id] && s.runsOut == null) { s.runsOut = y; s.bal = 0; }
      bal[s.id] = s.bal;
    }
    rows.push({ y, label: tyLabel(y), age: ageAt(from), from, frac, k: priceAt(tyStart), state, db, per, open, after, cash, other, savingsIncome, tax: t.tax, over: t.over, limit: t.limit, net, target, diff: net - target, bal, moves, isaIn });
  }
  const short = rows.filter((r) => r.diff < -1200);
  return {
    plan, cfg, start, rows, srcs, short, firstShort: short[0] || null, higher: rows.filter((r) => r.over > 100),
    tfcAllowance, tax: rows.reduce((t, r) => t + r.tax, 0), charges: srcs.reduce((t, s) => t + s.charges, 0),
    finals: P.finals, states: P.states, untilAge: plan.untilAge, inflation: plan.inflation,
  };
}
