// Income plan, tax year by tax year, in the pounds of each year.
// Your final salary pensions and State Pension come first. Then the pots and accounts you choose to
// use are drawn in your order, each "just enough" to reach your target: a pot up to the 40% line
// (or as needed, paying 40% if it must), an ISA's interest, or an account's capital. Anything set to
// "suggest" is only offered when there's a gap. Savings interest is taxed each year. Your costs plan
// is compared year by year, and what's left can be saved into an ISA.
import { taxYearOf, toBase, currencyOf } from './ledger.js';
import { valueOf, hasHoldings, holdings } from './invest.js';
import { estimateTax, taxRates, scottishRates } from './tax.js';
import { pensionAccounts, kindOf } from './pension.js';
import { incomePlan, planSettings, monthlyIn, potGrowthRate, taxFreeCash } from './retire.js';
import { costLines } from './plan.js';
import { NRB, RNRB, RNRB_TAPER } from './retire.js';
import { inNetWorth } from './ledger.js';
import { moneyInList, DEFER_RATE } from './sale.js';

const YEAR = 365.25 * 86400000;
// remembered, since the odds run the plan a thousand times over the same dates
const memo = (f, max = 20000) => { const c = new Map(); return (a, b) => { const k = a + '|' + b; let v = c.get(k); if (v === undefined) { if (c.size > max) c.clear(); v = f(a, b); c.set(k, v); } return v; }; };
const addMonths = memo((iso, n) => { const [y, m, d] = iso.split('-').map(Number); return new Date(Date.UTC(y, m - 1 + n, Math.min(d, 28))).toISOString().slice(0, 10); });
const yearsBetween = memo((a, b) => (Date.parse(b) - Date.parse(a)) / YEAR);
export const tyLabel = (y) => `${y}/${String((y + 1) % 100).padStart(2, '0')}`;
export const BANDS_FROZEN_TO = 2030; // 2030/31 is the last tax year with frozen thresholds
export const ISA_LIMIT = 2000000;

export const DEFAULT_TARGET = { monthly: 450000, start: null, growth: { mode: 'inflation', pct: null }, shape: { kind: 'level', age: 75, later: 350000 }, sources: {}, order: [], save: { to: null }, take: { leave: 50000000 } };
export const targetSettings = (L) => {
  const c = L.settings?.penTarget || {};
  return { ...DEFAULT_TARGET, ...c, growth: { ...DEFAULT_TARGET.growth, ...(c.growth || {}) }, shape: { ...DEFAULT_TARGET.shape, ...(c.shape || {}) }, save: { ...DEFAULT_TARGET.save, ...(c.save || {}) }, take: { ...DEFAULT_TARGET.take, ...(c.take || {}) } };
};
export const TOPUP_TYPES = ['isa', 'investment', 'savings', 'cash'];
// How each one is used. "use" ones are drawn in order; "suggest" ones are offered for a gap; "off" are kept.
export const POT_MODES = { line: 'Just enough, up to the 40% line', need: 'Just enough, paying 40% if needed', pct: 'A % of the pot each year', amount: 'A set £ each year' };
export const ACCT_MODES = { interest: 'Its interest, as needed', capital: 'Its money, as needed', pct: 'A % each year', amount: 'A set £ each year' };
export const ROLES = { use: 'Use', suggest: 'Suggest if short', off: 'Keep' };
const num = (v) => (v === '' || v == null || !isFinite(+v) ? null : +v);
const taxedSavings = (a) => ['savings', 'cash'].includes(a.type);

// The pots and accounts with your choices, in the order they're used
export function targetSources(L, cfg = targetSettings(L), plan = planSettings(L)) {
  const pots = pensionAccounts(L).filter((a) => kindOf(a) === 'dc').sort((x, y) => valueOf(L, y.id) - valueOf(L, x.id));
  const accts = L.accounts.filter((a) => !a.closed && TOPUP_TYPES.includes(a.type) && !(L.settings?.couple?.on && a.owner === 'partner'));
  const list = [...pots.map((a) => ({ a, kind: 'pot' })), ...accts.map((a) => ({ a, kind: 'account' }))].map((x, i) => {
    const c = cfg.sources?.[x.a.id] || {}, p = x.a.pension || {}, pot = x.kind === 'pot';
    // earlier versions: mode fill/off/pct/amount/interest
    const old = c.mode;
    const role = c.role || (old === 'off' ? (pot ? 'suggest' : 'off') : old ? 'use' : pot ? (i === 0 ? 'use' : 'suggest') : x.a.type === 'isa' ? 'use' : 'suggest');
    const how = c.how || (old === 'fill' ? (pot ? 'line' : 'capital') : ['pct', 'amount', 'interest'].includes(old) ? old : pot ? 'line' : x.a.type === 'isa' ? 'interest' : 'capital');
    return {
      ...x, id: x.a.id, role, how,
      pct: num(c.pct) ?? 0, amount: num(c.amount) ?? 0, keep: num(c.keep) ?? 0,
      growth: pot ? potGrowthRate(x.a, plan) : num(c.growth) ?? (['isa', 'investment'].includes(x.a.type) ? plan.growth : 3),
      charge: num(cfg.chargeOver?.[x.a.id]) ?? (pot ? num(p.charge) ?? 0 : num(c.charge) ?? 0),
      charge2: cfg.chargeOver?.[x.a.id] != null ? null : pot ? num(p.charge2) : num(c.charge2),
      chargeFrom: (pot ? p.chargeFrom : c.chargeFrom) || null,
      // tax-free cash: a quarter of each slice, a lump sum in a chosen year, or none (already taken)
      tfcWay: !pot ? null : p.tfcWay || (p.tfc === false ? 'none' : 'each'),
      tfc: pot && (p.tfcWay || (p.tfc === false ? 'none' : 'each')) !== 'none',
      crysNow: pot ? Math.max(0, num(p.crys) ?? 0) : 0, // already in drawdown, so taxed in full
      lumpYear: pot ? num(p.lumpYear) : null, lumpTo: pot ? p.lumpTo || null : null,
      // an investment account: dividends taxed each year, gains taxed when you sell
      gia: x.a.type === 'investment', yield: num(c.yield) ?? 2.5, costNow: num(c.cost),
      topUp: x.a.type === 'isa' ? { amount: num(c.topUp?.amount) ?? 0, from: c.topUp?.from || null } : null,
      taxed: taxedSavings(x.a),
      // for the odds: how much is in shares (the rest in gilts); cash accounts and cash ISAs earn cash rates
      cashLike: !pot && (!['isa', 'investment'].includes(x.a.type) || c.shares === 'cash' || (x.a.type === 'isa' && c.shares == null && /cash|fixed|saver|easy|notice|bond/i.test(x.a.name) && !/stock|share|invest/i.test(x.a.name))),
      shares: num(c.shares) ?? 60,
    };
  });
  const order = cfg.order || [];
  const rank = (s) => { const i = order.indexOf(s.id); return i < 0 ? 1000 + list.indexOf(s) : i; };
  return list.sort((x, y) => rank(x) - rank(y));
}
export const chargeOn = (s, iso) => (s.charge2 != null && s.chargeFrom && iso >= s.chargeFrom ? s.charge2 : s.charge);

// Income tax for a tax year: that year's rates, thresholds frozen to 2030/31 and rising with prices after
// x: { scot, dividends, gains } - Scottish rates on other income; dividends and capital gains from an investment account.
// The capital gains exemption (£3,000) and dividend allowance (£500) stay as they are; other thresholds as above.
export function taxFor(y, other, savings, infl, kBands = null, x = {}) {
  const k = kBands ?? (y > BANDS_FROZEN_TO ? Math.pow(1 + infl, y - BANDS_FROZEN_TO) : 1);
  const R = taxRates(y);
  const div = Math.max(0, x.dividends || 0), gains = Math.max(0, x.gains || 0);
  const t = estimateTax(y, { other: Math.max(0, other) / k, savings: Math.max(0, savings) / k, dividends: div / k, scot: !!x.scot });
  let tax = ((t.other.tax || 0) + (t.savings.tax || 0) + (t.dividends.tax || 0)) * k;
  // dividend allowance not indexed: the part of it the scaling added back is taxed at the dividend rate
  if (div && k > 1) tax += Math.min(div, R.dividendAllowance * k) * (1 - 1 / k) * R.dividends[t.band === 'basic' ? 0 : 1];
  let cgt = 0;
  if (gains) {
    const taxedGain = Math.max(0, gains - R.cgtExempt);
    const basicLeft = Math.max(0, (R.personalAllowance + R.basicBand) * k - other - savings - div);
    const low = Math.min(taxedGain, basicLeft);
    cgt = low * R.cgt[0] + (taxedGain - low) * R.cgt[1];
  }
  const limit = (R.personalAllowance + (x.scot ? scottishRates(y).higherFrom : R.basicBand)) * k;
  return { tax: Math.round(tax + cgt), cgt: Math.round(cgt), divTax: Math.round(t.dividends.tax * k || 0), limit, over: Math.max(0, other + savings - limit) };
}

// Your costs plan, a year at a time, each line rising by its own rate
export function costsByYear(L, today) {
  const lines = costLines(L, today, L.settings?.costPlan || {}).filter((x) => !x.off);
  const annual = lines.reduce((t, x) => t + x.annual, 0);
  const rate = annual ? lines.reduce((t, x) => t + x.annual * x.rate, 0) / annual : 3;
  return { lines, annual, rate, at: (iso) => lines.reduce((t, x) => t + x.annual * Math.pow(1 + x.rate / 100, Math.max(0, yearsBetween(today, iso))), 0) };
}

// The odds run the plan on a thousand paths with the same accounts: the set-up is worked out once.
// Cleared at the start of each odds job, so edits are always picked up.
let planCache = new Map();
export const clearPlanCache = () => { planCache = new Map(); };

// taxable income each tax year in today's money, from the plan without money coming in: for capital gains tax
const MI_CACHE = new Map();
export function moneyInIncomes(L, today, dob, override) {
  const key = JSON.stringify([today, dob, L.transactions.length, L.valuations.length, L.accounts.length, L.settings?.penTarget?.monthly, L.settings?.penTarget?.start, override.stateTest || L.settings?.penTarget?.stateTest || null]);
  if (MI_CACHE.has(key)) return MI_CACHE.get(key);
  const T = targetPlan(L, today, dob, { moneyIn: [] });
  const me = {};
  for (const r of T.rows || []) me[r.y] = Math.round(((r.other || 0) + (r.savingsIncome || 0)) / r.k / Math.max(r.frac, 0.01)) || 0;
  const first = (T.rows || [])[0];
  me.any = L.settings?.income != null ? +L.settings.income : first ? me[first.y] : 0;
  const c = L.settings?.couple || {};
  const out = { me, them: { any: +c.income || 0 } };
  if (MI_CACHE.size > 30) MI_CACHE.clear();
  MI_CACHE.set(key, out);
  return out;
}
export const DRAWS = { target: 'Your target, rising with prices', pct: 'A % of your pots each year', years: 'Spread over your remaining years' };
export const STATE_TESTS = { later: 'Starts a year later', cut: '20% less', prices: 'Rises only with prices', none: 'No State Pension' };
export function stateTestOf(t) {
  const x = t || {};
  return { later: x.later ? (+x.later || 1) : 0, cut: x.cut ? (+x.cut === 1 ? 20 : +x.cut || 20) : 0, prices: !!x.prices, none: !!x.none };
}
export function targetPlan(L, today, dob, override = {}) {
  const base = targetSettings(L), stress = override.stress || null;
  const plan0 = planSettings(L), plan = stress?.inflation != null ? { ...plan0, inflation: stress.inflation } : plan0;
  const cfg = { ...base, ...override, growth: { ...base.growth, ...(override.growth || {}) }, shape: { ...base.shape, ...(override.shape || {}) }, save: { ...base.save, ...(override.save || {}) } };
  // money coming in on a date (an inheritance, a lump sum, selling a property), in today's money, and
  // running costs that stop after a property is sold
  const moneyIn = cfg.moneyIn?.length ? moneyInList(L, cfg.moneyIn, today, moneyInIncomes(L, today, dob, override)) : [];
  if (!dob || /^\d{4}$/.test(String(dob))) return { needDob: true };
  const ck = override.path ? JSON.stringify([today, dob, override.untilAge, cfg.sources, cfg.order, cfg.start, plan0, cfg.stateTest || null, cfg.chargeOver || null]) : null;
  const C = ck && planCache.get(ck);
  const P = C ? C.P : incomePlan(L, today, dob);
  if (P.needDob) return { needDob: true };
  const infl = plan.inflation / 100;
  const priceAt = (iso) => Math.pow(1 + infl, Math.max(0, yearsBetween(today, iso)));
  const costs = C ? C.costs : costsByYear(L, today);
  const g = cfg.growth.mode === 'fixed' ? 0 : cfg.growth.mode === 'costs' ? costs.rate / 100 : cfg.growth.mode === 'pct' ? (num(cfg.growth.pct) ?? plan.inflation) / 100 : infl;
  const targetAt = (iso) => Math.pow(1 + g, Math.max(0, yearsBetween(today, iso)));
  const firstDb = P.finals.filter((x) => x.amount && x.from).map((x) => x.from).sort()[0];
  let start = cfg.start || (firstDb && firstDb > today ? firstDb : P.retire > today ? P.retire : today);
  if (start < today) start = today;
  const y0 = taxYearOf(start);
  const ageAt = (iso) => Math.floor(yearsBetween(dob, iso));
  const untilAge = override.untilAge || plan.untilAge;
  const endYear = taxYearOf(new Date(Date.parse(dob) + untilAge * YEAR).toISOString().slice(0, 10)) - 1;
  // a path of yearly returns and inflation (from history or a random run) in place of the steady rates
  const path = override.path || null, guard = override.guard || null;
  const scot = !!L.settings?.scottish;
  const mixOf = (s) => (s.cashLike ? null : Math.max(0, Math.min(100, s.shares ?? 60)) / 100);
  const yearRate = (s, i) => { const m = mixOf(s); return m == null ? path.cash[i] : m * path.shares[i] + (1 - m) * path.gilts[i]; };
  // guaranteed income, month by month: a final salary pension at its amount from its start date,
  // the State Pension from today's figure; each rises by its own yearly increase
  const streams = [
    ...P.finals.filter((x) => x.amount && x.from).map((x) => ({ id: 'db', a: x.a, from: x.from, base: x.amount, at: x.from, inc: x.inc })),
    ...P.states.filter((x) => x.amount && x.from).map((x) => ({ id: 'state', a: x.a, from: x.from, base: x.amount, at: today, inc: x.inc })),
  ];
  // State Pension tests: what if it starts later, is cut, rises only with prices, or doesn't come at all
  const ST = stateTestOf(cfg.stateTest);
  for (const st of streams) {
    if (st.id !== 'state') continue;
    if (ST.later) st.from = addMonths(st.from, 12 * ST.later);
    if (ST.cut) st.base = Math.round(st.base * (1 - ST.cut / 100));
    if (ST.prices) st.inc = plan.inflation;
    if (ST.none) st.base = 0;
  }
  // putting off claiming the State Pension: later, and bigger by just under 5.8% for each year; the extra rises with prices
  const DF = Math.max(0, Math.min(5, Math.round(+cfg.defer || 0)));
  if (DF) for (const st of streams.filter((x) => x.id === 'state')) {
    st.from = addMonths(st.from, 12 * DF);
    if (st.base) streams.push({ ...st, base: Math.round(st.base * DEFER_RATE * DF), inc: plan.inflation });
  }
  const monthOf = (st, iso) => (iso < st.from ? 0 : (st.base / 12) * Math.pow(1 + st.inc / 100, Math.max(0, yearsBetween(st.at, iso))));
  const srcs = C ? C.srcs.map((x) => ({ ...x })) : targetSources(L, cfg, plan0);
  // stress tests: lower growth on investments, or a fall in the first year
  const invested = (s) => s.kind === 'pot' || ['isa', 'investment'].includes(s.a.type);
  if (stress?.growth) for (const s of srcs) if (invested(s)) s.growth = Math.max(0, s.growth + stress.growth);
  const months = Math.max(0, Math.round(yearsBetween(today, start) * 12));
  if (!C) for (const s of srcs) {
    let v = toBase(L, valueOf(L, s.id, today), currencyOf(L, s.id));
    s.now = v;
    const pay = s.kind === 'pot' && s.a.pension?.status === 'active' ? monthlyIn(L, s.id, today) : 0;
    let pre = 0;
    for (let i = 0; i < months; i++) { const d = addMonths(today, i); pre += (v * chargeOn(s, d) / 100 / 12) / priceAt(d); v = v * Math.pow(1 + (s.growth - chargeOn(s, d)) / 100, 1 / 12) + pay; }
    Object.assign(s, { start: Math.round(v), bal: Math.round(v), chargesBefore: Math.round(pre), chargesReal: 0, charges: 0, growthTotal: 0, taken: 0, freeTotal: 0, runsOut: null, tfcEnds: null, capped: false, used: false, cgtTotal: 0, divTaxTotal: 0, lump: 0 });
    // the crystallised part grows with the pot; with no tax-free cash left to take, it's all crystallised
    s.crys = s.kind === 'pot' ? (s.tfcWay === 'none' ? s.bal : Math.min(s.bal, Math.round(s.crysNow * (s.now ? v / s.now : 1)))) : 0;
    if (s.gia) {
      const known = s.costNow ?? (hasHoldings(L, s.id) ? toBase(L, holdings(L, s.id).reduce((t, h) => t + Math.max(0, h.cost), 0), currencyOf(L, s.id)) : null);
      s.cost = Math.min(s.bal, known ?? Math.round(s.now * 0.7));
      s.costGuessed = known == null;
    }
  }
  const tfcAllowance = C ? C.tfcAllowance : taxFreeCash(L, today).left;
  const streamY = C ? C.streamY : {};
  if (ck && !C) planCache.set(ck, { P, costs, srcs: srcs.map((x) => ({ ...x })), tfcAllowance, streamY });
  let tfcLeft = tfcAllowance;
  // what-if: part of a pot buys an annuity when the plan starts (a quarter of it taken tax-free first)
  const annOpt = override.annuity || null;
  let ann = null;
  if (annOpt) {
    const s = srcs.find((x) => x.id === annOpt.id && x.kind === 'pot');
    if (s && s.bal > 0) {
      const share = Math.round(s.bal * Math.min(100, Math.max(0, annOpt.pct ?? 100)) / 100);
      const crysPart = s.bal ? Math.round(s.crys * share / s.bal) : 0;
      const lump = annOpt.tfc !== false && s.tfc ? Math.min(Math.round((share - crysPart) * 0.25), tfcLeft) : 0;
      tfcLeft -= lump;
      const to = lump ? srcs.find((x) => x.kind === 'account' && x.role === 'use' && !x.cashLike) || srcs.find((x) => x.kind === 'account') : null;
      const lumpKept = to ? lump : 0;
      if (to) { to.bal += lump; if (to.gia) to.cost = (to.cost || 0) + lump; }
      const buy = share - lumpKept;
      s.bal -= share; s.crys = Math.max(0, s.crys - crysPart); s.start = s.bal;
      ann = { id: s.id, name: s.a.name, type: annOpt.type || 'level', rate: annOpt.rate, buy, lump: lumpKept, lumpTo: to?.a.name || null, annual: Math.round(buy * annOpt.rate / 100), at: start };
    }
  }
  const saveTo = cfg.save?.to && srcs.find((s) => s.id === cfg.save.to);
  const rows = [];
  let kPath = priceAt(`${y0}-04-06`), adjDb = 1, adjState = 1, badYear = false, cutYears = 0, upYears = 0, toppedYears = 0;
  let kBands = y0 > BANDS_FROZEN_TO ? Math.pow(1 + infl, y0 - BANDS_FROZEN_TO) : 1; // to the start, at your inflation
  const kPath0 = kPath;
  const endIso = new Date(Date.parse(dob) + untilAge * YEAR).toISOString().slice(0, 10);
  const oneOffDates = oneOffList(cfg.oneOffs, start, endIso);
  const dbInc = (P.finals.find((x) => x.amount && x.from)?.inc ?? 0) / 100, stInc = (P.states.find((x) => x.amount && x.from)?.inc ?? 0) / 100;
  for (let y = y0; y <= endYear; y++) {
    const i = y - y0;
    if (path && i > 0) {
      const f = path.infl[i - 1];
      kPath *= 1 + f;
      if (y > BANDS_FROZEN_TO) kBands *= 1 + f; // after the freeze, tax thresholds follow that path's prices
      // final salary pensions rise with prices up to 5% (none if yours has no increase); the State Pension by at least 2.5%
      adjDb *= (1 + (dbInc > 0 ? Math.max(0, Math.min(0.05, f)) : 0)) / (1 + dbInc);
      adjState *= (1 + (stInc > 0 ? (ST.prices ? f : Math.max(0.025, f)) : 0)) / (1 + (ST.prices ? plan.inflation / 100 : stInc));
    }
    const tyStart = `${y}-04-06`, next = `${y + 1}-04-06`;
    const from = y === y0 ? start : tyStart;
    const frac = Math.min(1, Math.max(0, (Date.parse(next) - Date.parse(from)) / (Date.parse(next) - Date.parse(tyStart))));
    const age = ageAt(from);
    let state = 0, db = 0;
    const sy = streamY[y];
    if (sy) [state, db] = sy;
    else {
      for (let i = 0; i < 12; i++) {
        const d = addMonths(tyStart, i);
        if (d < from) continue;
        for (const st of streams) { const v = monthOf(st, d); if (st.id === 'db') db += v; else state += v; }
      }
      if (ck) streamY[y] = [state, db];
    }
    state = Math.round(state * adjState); db = Math.round(db * adjDb);
    let annY = 0;
    if (ann) {
      // level stays the same in pounds; RPI-linked rises with prices; 3% a year rises 3%
      const yrs = Math.max(0, yearsBetween(ann.at, from));
      const f = ann.type === 'rpi' ? (path ? kPath / kPath0 : priceAt(from) / priceAt(ann.at)) : ann.type === 'esc3' ? Math.pow(1.03, Math.floor(yrs)) : 1;
      annY = Math.round(ann.annual * frac * f);
      db += annY;
    }
    const later = cfg.shape.kind === 'step' && age >= cfg.shape.age;
    const monthly = later ? cfg.shape.later : cfg.monthly;
    const care = cfg.care?.on && age >= (cfg.care.age || 85) ? Math.round((cfg.care.annual || 0) * targetAt(tyStart) * frac) : 0;
    const kT = path && cfg.growth.mode === 'inflation' ? kPath : targetAt(tyStart);
    let target = Math.round(monthly * 12 * kT * frac) + care;
    // guardrails: a year after investments fall, take less (but not below your floor); after a good run, a rise
    let guarded = null;
    if (guard && path) {
      if (badYear && guard.cut) { target = Math.max(Math.round(target * (1 - guard.cut / 100)), Math.round((guard.floor || 0) * 12 * kT * frac) + care, 0); guarded = 'cut'; cutYears++; }
      else if (guard.up && guard.base && i > 0) {
        const inv = srcs.filter(invested).reduce((t, s) => t + s.bal, 0);
        if (guard.base[i] && inv / kPath >= guard.base[i] * 1.2) { target = Math.round(target * (1 + (guard.upPct || 10) / 100)); guarded = 'up'; upYears++; }
      }
    }
    // another way of taking your money: a % of what's invested each year, or what's invested spread over the
    // years left; your guaranteed pensions come on top. The target is what that pays after tax, roughly.
    const want = target;
    const draw = cfg.draw && DRAWS[cfg.draw.kind] ? cfg.draw : null;
    if (draw && frac > 0) {
      const inv = srcs.filter((s) => invested(s) && s.role !== 'off').reduce((t, s) => t + Math.max(0, s.bal - (s.keep || 0)), 0);
      let take = 0;
      if (draw.kind === 'pct') take = inv * (Math.max(0, Math.min(draw.pct ?? 4, 20)) / 100);
      else { const left = Math.max(1, endYear - y + 1), r = (draw.real ?? 2) / 100; take = r ? inv * r / (1 - Math.pow(1 + r, -left)) : inv / left; }
      take = Math.round(take * frac);
      const gross = state + db + take, kb = kBands || 1;
      const tx = estimateTax(Math.min(y, taxYearOf(today) + 1), { other: Math.round((state + db + take * 0.75) / kb), scot }).other.tax * kb;
      target = Math.max(0, Math.round(gross - tx)) + care;
    }
    // dated one-off costs (a car, a kitchen), in today's money, rising with prices to when they're paid
    let oneOff = 0;
    for (const o of oneOffDates) if (o.date >= from && o.date < next) oneOff += Math.round(o.amount * (path ? kPath : priceAt(o.date)));
    let moneyInY = 0, runSaved = 0;
    for (const m of moneyIn) {
      if (!m.in && m.date < next && m.date >= today && m.amount > 0) {
        m.in = true;
        const amt = Math.round(m.amount * (path ? kPath : priceAt(m.date)));
        const dest = srcs.find((x) => x.id === m.into) || srcs.find((x) => x.cashLike) || srcs.find((x) => x.kind !== 'pot');
        if (dest) { dest.bal += amt; if (dest.gia) dest.cost = (dest.cost || 0) + amt; moneyInY += amt; }
      }
      if (m.run > 0 && m.date < next) {
        const part = m.date <= from ? 1 : Math.max(0, (Date.parse(next) - Date.parse(m.date)) / (Date.parse(next) - Date.parse(from)));
        runSaved += Math.round(m.run * part * (path ? kPath : priceAt(from)) * frac);
      }
    }
    if (runSaved) target = Math.max(0, target - runSaved);
    target += oneOff;
    // ISA top-ups each April, from a savings account, within the yearly allowance
    let isaIn = 0;
    if (y > taxYearOf(today)) for (const s of srcs) {
      if (!s.topUp?.amount || !s.topUp.from) continue;
      const src = srcs.find((x) => x.id === s.topUp.from); if (!src) continue;
      const amt = Math.min(Math.round(s.topUp.amount), Math.max(0, src.bal - src.keep), ISA_LIMIT - isaIn);
      if (amt > 0) { src.bal -= amt; s.bal += amt; isaIn += amt; }
    }
    // tax-free cash as a lump sum this year: the pot is crystallised, the quarter goes where you chose
    const lumps = [];
    for (const s of srcs) {
      if (s.kind !== 'pot' || s.tfcWay !== 'lump' || y !== (s.lumpYear ?? y0) || s.bal <= s.crys) continue;
      const amt = Math.max(0, Math.min(Math.round((s.bal - s.crys) / 4), tfcLeft));
      tfcLeft -= amt; s.bal -= amt; s.crys = s.bal; s.lump = amt; s.freeTotal += amt;
      let dest = srcs.find((x) => x.id === s.lumpTo && x.kind !== 'pot') || null, rest = amt;
      if (dest?.a.type === 'isa') { const into = Math.min(rest, Math.max(0, ISA_LIMIT - isaIn)); dest.bal += into; isaIn += into; rest -= into; dest = srcs.find((x) => x.kind !== 'pot' && x.taxed) || null; }
      if (dest && rest) { dest.bal += rest; if (dest.gia) dest.cost += rest; rest = 0; }
      lumps.push({ id: s.id, amount: amt, to: s.lumpTo, spare: rest });
    }
    const interest = {};
    for (const s of srcs) interest[s.id] = Math.round(s.bal * (path ? yearRate(s, i) : s.growth / 100) * frac);
    const savingsIncome = srcs.filter((s) => s.taxed).reduce((t, s) => t + Math.max(0, interest[s.id]), 0);
    // dividends in an investment account, taxed each year and reinvested
    const divs = {};
    for (const s of srcs) if (s.gia) divs[s.id] = Math.round(s.bal * Math.max(0, Math.min(s.yield, 20)) / 100 * frac);
    const dividends = Object.values(divs).reduce((a, v) => a + v, 0);
    let cash = state + db + lumps.reduce((a, l) => a + l.spare, 0), other = state + db, gains = 0;
    const per = {}, open = {};
    for (const s of srcs) open[s.id] = s.bal;
    const lumpNow = (s) => s.tfcWay === 'lump' && y >= (s.lumpYear ?? y0);
    const freeOf = (s, x) => (s.kind !== 'pot' ? x : s.tfcWay === 'none' || lumpNow(s) ? 0 : Math.min(Math.round(Math.max(0, x - s.crys) / 4), tfcLeft));
    const gainOf = (s, x) => (s.gia && s.bal > 0 ? Math.round(x * Math.max(0, 1 - s.cost / s.bal)) : 0);
    const take = (s, x, fromInterest = false) => {
      x = Math.round(Math.min(x, fromInterest ? interest[s.id] - (per[s.id]?.cash || 0) : Math.max(0, s.bal - s.keep))); if (x <= 0) return;
      const free = freeOf(s, x);
      if (s.kind === 'pot') {
        if (s.tfcWay === 'each' && free < Math.round(Math.max(0, x - s.crys) / 4) - 1 && s.tfcEnds == null) s.tfcEnds = y;
        tfcLeft -= free; other += x - free; s.crys = Math.max(0, s.crys - x);
      }
      if (s.gia) { const g = gainOf(s, x); gains += g; if (s.bal > 0) s.cost = Math.max(0, s.cost - Math.round(x * s.cost / s.bal)); }
      cash += x; s.taken += x; s.freeTotal += free; s.used = true;
      if (!fromInterest) s.bal -= x;
      const p = per[s.id] || (per[s.id] = { cash: 0, free: 0, interest: 0 });
      p.cash += x; p.free += free; if (fromInterest) p.interest += x;
    };
    const live = (s) => s.role === 'use' && s.bal > 0;
    const tx = (g = 0) => ({ scot, dividends, gains: gains + g });
    const netNow = (extra = 0, taxedExtra = 0, gainExtra = 0) => cash + extra - taxFor(y, other + taxedExtra, savingsIncome, infl, path ? kBands : null, tx(gainExtra)).tax;
    const netWith = (s, x) => { const f = freeOf(s, x); return netNow(x, s.kind === 'pot' ? x - f : 0, gainOf(s, x)); };
    // set amounts first, in order
    for (const s of srcs) {
      if (!live(s)) continue;
      if (s.how === 'pct') take(s, s.bal * s.pct / 100 * frac);
      else if (s.how === 'amount') take(s, s.amount * priceAt(tyStart) * frac);
    }
    // then just enough from each, in order, to reach the target
    for (const s of srcs) {
      if (!live(s) || !['line', 'need', 'interest', 'capital'].includes(s.how)) continue;
      if (netNow() >= target) break;
      const room = s.how === 'interest' ? Math.max(0, interest[s.id] - (per[s.id]?.cash || 0)) : Math.max(0, s.bal - s.keep);
      const netOf = (x) => netWith(s, x);
      let hi = room;
      if (s.how === 'line') {
        const head = Math.max(0, taxFor(y, other, savingsIncome, infl, path ? kBands : null, tx()).limit - other - savingsIncome);
        // the most whose taxed part fits under the line: crystallised money first (all taxed), then a quarter free
        const each = s.tfcWay === 'each' || (s.tfcWay === 'lump' && !lumpNow(s));
        hi = Math.min(hi, each && !lumpNow(s) ? (head <= s.crys ? head : s.crys + Math.min((head - s.crys) / 0.75, (head - s.crys) + tfcLeft)) : head);
      }
      let x = hi;
      if (netOf(hi) > target) { let lo = 0; for (let i = 0; i < 40 && hi - lo > 50; i++) { const m = (lo + hi) / 2; if (netOf(m) >= target) hi = m; else lo = m; } x = Math.ceil(hi); }
      if (s.how === 'line' && x < room && netOf(x) < target - 1200) s.capped = true;
      take(s, x, s.how === 'interest');
    }
    // on a path: if still short, draw on anything not kept in reserve, paying 40% if it must,
    // because the question is whether the money lasts
    if (path && netNow() < target - 1200) {
      let topped = false;
      for (const s of srcs) {
        if (s.role === 'off' || s.bal - s.keep <= 0) continue;
        if (netNow() >= target) break;
        const room = Math.max(0, s.bal - s.keep);
        const netOf = (x) => netWith(s, x);
        let x = room;
        if (netOf(room) > target) { let lo = 0, hi = room; for (let j = 0; j < 30 && hi - lo > 50; j++) { const m = (lo + hi) / 2; if (netOf(m) >= target) hi = m; else lo = m; } x = Math.ceil(hi); }
        if (x > 0) { take(s, x); topped = true; }
      }
      if (topped) toppedYears++;
    }
    const t = taxFor(y, other, savingsIncome, infl, path ? kBands : null, tx());
    const net = cash - t.tax;
    // each part after tax: the tax shared in proportion to what's taxed
    const taxedOf = (id) => (id === 'state' ? state : id === 'db' ? db : per[id].cash - per[id].free);
    const taxedSum = state + db + Object.keys(per).reduce((a, id) => a + taxedOf(id), 0);
    const after = {};
    for (const id of ['state', 'db', ...Object.keys(per)]) {
      const gr = id === 'state' ? state : id === 'db' ? db : per[id].cash;
      if (gr) after[id] = gr - (taxedSum > 0 ? t.tax * taxedOf(id) / taxedSum : 0);
    }
    const sumAfter = Object.values(after).reduce((a, v) => a + v, 0);
    for (const id of Object.keys(after)) after[id] = Math.round(sumAfter > 0 ? after[id] * net / sumAfter : 0);
    // your costs plan, and what's left
    const cost = Math.round(costs.at(tyStart) * frac);
    let saved = 0;
    if (saveTo && costs.annual && net > cost) { saved = Math.min(net - cost, Math.max(0, ISA_LIMIT - isaIn)); }
    // growth and charges on what's left (interest paid out isn't added)
    const bal = {};
    const crash = stress?.crash && y === y0 ? 1 - stress.crash : 1;
    for (const s of srcs) {
      if (crash !== 1 && invested(s)) s.bal = Math.round(s.bal * crash);
      const c = chargeOn(s, tyStart);
      const grew = interest[s.id] - (per[s.id]?.interest || 0);
      const ch = Math.round(s.bal * c / 100 * frac);
      const was = s.bal;
      s.bal += grew - ch; s.charges += ch; s.chargesReal += ch / (path ? kPath : priceAt(tyStart)); s.growthTotal += interest[s.id];
      if (s.kind === 'pot' && was > 0) s.crys = Math.min(s.bal, Math.round(s.crys * Math.max(0, s.bal) / was));
      if (s.gia) s.cost = Math.min(Math.max(0, s.bal), s.cost + (divs[s.id] || 0));
      if (saveTo && s.id === saveTo.id) s.bal += saved;
      if (s.bal < 100 && per[s.id] && s.runsOut == null) { s.runsOut = y; s.bal = 0; }
      bal[s.id] = Math.round(s.bal);
    }
    if (path) badYear = srcs.filter(invested).reduce((t, s) => t + interest[s.id], 0) < 0;
    rows.push({ y, label: tyLabel(y), age, from, frac, k: path ? kPath : priceAt(tyStart), guarded, state, db, ann: annY, oneOff, per, open, after, cash, other, savingsIncome, dividends, gains, cgt: t.cgt, divTax: t.divTax, lumps, crys: Object.fromEntries(srcs.filter((s) => s.kind === 'pot').map((s) => [s.id, s.crys])), tax: t.tax, over: t.over, limit: t.limit, net, target, want, moneyIn: moneyInY, runSaved, diff: net - target, bal, cost, left: net - cost, saved, later, isaIn, care });
  }
  const short = rows.filter((r) => r.diff < -1200);
  const end = rows[rows.length - 1];
  return {
    plan, cfg, start, rows, srcs, ann, short, firstShort: short[0] || null, higher: rows.filter((r) => r.over > 100),
    tfcAllowance, tax: rows.reduce((t, r) => t + r.tax, 0), cgt: rows.reduce((t, r) => t + (r.cgt || 0), 0), divTax: rows.reduce((t, r) => t + (r.divTax || 0), 0), scot, charges: srcs.reduce((t, s) => t + s.charges, 0),
    cutYears, upYears, toppedYears, finals: P.finals, states: P.states, streams, untilAge, inflation: plan.inflation, growth: g * 100, costs,
    leftAtEnd: end ? srcs.reduce((t, s) => t + s.bal, 0) : 0, leftReal: end ? srcs.reduce((t, s) => t + s.bal, 0) / (path ? kPath : priceAt(end.from)) : 0,
  };
}

// Each time a one-off cost falls due between two dates: its own date, then every so many years
export function oneOffList(list, from, to) {
  const out = [];
  for (const o of list || []) {
    if (!o?.date || !(o.amount > 0)) continue;
    const every = Math.max(0, Math.round(+o.every || 0));
    let d = o.date, n = 0;
    while (d <= to && n < 60) {
      if (d >= from && (!o.until || d <= o.until)) out.push({ id: o.id, name: o.name, date: d, amount: o.amount });
      if (!every) break;
      n++; d = `${+o.date.slice(0, 4) + every * n}${o.date.slice(4)}`;
    }
  }
  return out.sort((a, b) => a.date.localeCompare(b.date));
}

// The periods when nothing new starts: a final salary pension, the State Pension, or your lower amount
export function periods(T) {
  const out = [];
  const startsIn = (r) => T.streams.filter((st) => st.from >= `${r.y}-04-06` && st.from < `${r.y + 1}-04-06`);
  for (const r of T.rows) {
    const news = startsIn(r);
    const cur = out[out.length - 1];
    if (!cur || (news.length && r !== T.rows[0]) || r.later !== cur.rows[0].later) out.push({ rows: [r], news: news.filter((st) => r !== T.rows[0] || st.from > T.start), later: r.later });
    else cur.rows.push(r);
  }
  for (const p of out) {
    p.first = p.rows[0]; p.last = p.rows[p.rows.length - 1];
    p.show = p.rows.find((r) => r.frac > 0.99 && Object.keys(r.per).length >= Object.keys(p.first.per).length) || p.rows.find((r) => r.frac > 0.99) || p.first;
    p.short = p.rows.filter((r) => r.diff < -1200);
    p.higher = p.rows.filter((r) => r.over > 100);
  }
  return out;
}

// Ways to fill a gap: each changes one thing, and says what it costs. Worked out by running the plan again.
export function suggestions(L, today, dob, T) {
  if (!T.firstShort) return [];
  const cfg = T.cfg, out = [];
  const gapNow = (X) => X.short.length;
  const with_ = (id, patch) => ({ sources: { ...cfg.sources, [id]: { ...(cfg.sources?.[id] || {}), ...patch } }, order: T.srcs.map((s) => s.id) });
  const try_ = (title, over, note) => {
    const X = targetPlan(L, today, dob, over);
    if (X.needDob) return;
    const fixed = T.short.length - X.short.length;
    if (fixed <= 0) return;
    out.push({ title, over, note: note(X), fixed, left: X.short.length, X });
  };
  for (const s of T.srcs) {
    if (s.role === 'use' && s.how === 'line') try_(`Let ${s.a.name} pay 40% if needed`, with_(s.id, { how: 'need' }), (X) => `Fills ${T.short.length - X.short.length} more year${T.short.length - X.short.length === 1 ? '' : 's'}; about ${money(X.tax - T.tax)} more tax over the plan.`);
    if (s.role === 'use' && s.how === 'interest') try_(`Take ${s.a.name}'s money too`, with_(s.id, { how: 'capital' }), (X) => `Tax-free. ${X.srcs.find((x) => x.id === s.id).runsOut ? `It runs out in ${tyLabel(X.srcs.find((x) => x.id === s.id).runsOut)}.` : `${money(X.srcs.find((x) => x.id === s.id).bal / (X.rows[X.rows.length - 1]?.k || 1))} left at the end, in today's money.`}`);
    if (s.role === 'suggest') {
      const how = s.kind === 'pot' ? 'line' : s.a.type === 'isa' ? 'interest' : 'capital';
      const order = [...T.srcs.filter((x) => x.role === 'use').map((x) => x.id), s.id, ...T.srcs.filter((x) => x.role !== 'use' && x.id !== s.id).map((x) => x.id)];
      try_(`Use ${s.a.name}`, { ...with_(s.id, { role: 'use', how }), order }, (X) => s.kind === 'pot' ? `Up to the 40% line, a quarter tax-free.${X.tax > T.tax ? ` About ${money(X.tax - T.tax)} more tax over the plan.` : ''}` : s.a.type === 'isa' ? 'Its interest, tax-free; the money stays.' : `Its money as needed, tax-free${s.keep ? `, keeping ${money(s.keep)}` : ''}.`);
      if (s.kind === 'pot') try_(`Use ${s.a.name}, paying 40% if needed`, { ...with_(s.id, { role: 'use', how: 'need' }), order }, (X) => `About ${money(X.tax - T.tax)} more tax over the plan.`);
    }
  }
  // the most you could have each month with what you're using now
  let lo = 0, hi = cfg.monthly;
  for (let i = 0; i < 22; i++) { const m = (lo + hi) / 2; const X = targetPlan(L, today, dob, { monthly: m, shape: { ...cfg.shape, later: Math.min(cfg.shape.later, m) } }); if (X.short.length) hi = m; else lo = m; }
  if (lo > 0) out.push({ title: `Lower the target to ${money(Math.floor(lo / 1000) * 1000)} a month`, over: { monthly: Math.floor(lo / 1000) * 1000 }, note: () => 'Met every year with what you use now.', fixed: T.short.length, left: 0, lower: true });
  out.forEach((x) => { if (typeof x.note === 'function') x.note = x.note(); });
  const lower = out.filter((x) => x.lower);
  return [...out.filter((x) => !x.lower).sort((a, b) => a.left - b.left).slice(0, 4), ...lower];
}
const money = (p) => '£' + Math.round((p || 0) / 100).toLocaleString('en-GB');

// What can I take? The most a month, level or more-early-less-later, while leaving an amount at the
// end (in today's money). Pots are used biggest first, paying 40% if needed; your reserves are kept.
export function maxTake(L, today, dob, { leave = 50000000, keep = [], keepIsas = true, kind = 'level', age = 75, later = 350000, stress = null, quick = false } = {}) {
  const T0 = targetPlan(L, today, dob);
  if (T0.needDob) return null;
  const sources = {}, order = [];
  const pots = T0.srcs.filter((s) => s.kind === 'pot').sort((a, b) => b.start - a.start);
  for (const s of pots) { sources[s.id] = { ...(T0.cfg.sources?.[s.id] || {}), role: keep.includes(s.id) ? 'off' : 'use', how: 'need' }; if (!keep.includes(s.id)) order.push(s.id); }
  for (const s of T0.srcs.filter((x) => x.kind !== 'pot')) {
    const isa = s.a.type === 'isa';
    const role = keep.includes(s.id) || (isa && keepIsas) ? 'off' : 'use';
    sources[s.id] = { ...(T0.cfg.sources?.[s.id] || {}), role, how: isa ? 'capital' : 'capital' };
    order.push(s.id);
  }
  const run = (m) => targetPlan(L, today, dob, { monthly: m, sources, order, shape: { kind, age, later }, save: { to: null }, ...(stress ? { stress } : {}) });
  const ok = (X) => !X.short.length && X.leftReal >= leave;
  let lo = 0, hi = 3000000;
  if (!ok(run(lo + 10000))) return { monthly: 0, X: run(0), sources, order, kind, age, later };
  for (let i = 0; i < (quick ? 15 : 24); i++) { const m = (lo + hi) / 2; if (ok(run(m))) lo = m; else hi = m; }
  const monthly = Math.floor(lo / 1000) * 1000;
  return { monthly, X: run(monthly), sources, order, kind, age, later };
}

// ---------- stress tests
export const STRESS = [
  { id: 'base', name: 'As planned', note: 'Your growth and inflation' },
  { id: 'low', name: 'Lower returns', note: 'Investments grow 2% a year less', stress: { growth: -2 } },
  { id: 'infl', name: 'Higher inflation', note: 'Inflation of 4% a year', stress: { inflation: 4 } },
  { id: 'crash', name: 'Early 30% fall', note: 'Investments fall 30% in the first year, then recover at your rates', stress: { crash: 0.3 } },
];
export function stressTests(L, today, dob, take = null) {
  return STRESS.map((x) => {
    const T = targetPlan(L, today, dob, x.stress ? { stress: x.stress } : {});
    const M = take ? maxTake(L, today, dob, { ...take, stress: x.stress, quick: true }) : null;
    return { ...x, T, short: T.short.length, firstShort: T.firstShort, leftReal: T.leftReal, take: M?.monthly ?? null };
  });
}

// ---------- inheritance tax at the end of the plan, in today's money
// Pension pots count from 6 April 2027. Bands are frozen to April 2031, then assumed to rise with prices.
export function estateAtEnd(L, today, T) {
  const end = T.rows[T.rows.length - 1]; if (!end) return null;
  const k = end.k;
  const inPlan = new Set(T.srcs.map((s) => s.id));
  let other = 0, home = 0;
  for (const a of L.accounts.filter((x) => !x.closed && inNetWorth(x) && !inPlan.has(x.id))) {
    if (a.type === 'pension') continue; // final salary pensions end with you
    const v = toBase(L, valueOf(L, a.id, today), currencyOf(L, a.id));
    if (a.type === 'property' && a.home !== false && !a.property?.let) home += v;
    other += v;
  }
  const pots = T.srcs.filter((s) => s.kind === 'pot').reduce((t, s) => t + s.bal, 0) / k;
  const rest = T.srcs.filter((s) => s.kind !== 'pot').reduce((t, s) => t + s.bal, 0) / k;
  const est = L.settings?.estate || {};
  // frozen bands lose value until April 2031, then keep pace
  const shrink = Math.pow(1 + T.inflation / 100, Math.max(0, Math.min(2031, +end.from.slice(0, 4)) - +today.slice(0, 4)));
  const nrb = NRB * (1 + (+est.transferNRB || 0)) / shrink;
  const estate = pots + rest + other;
  const taper = Math.max(0, (estate - RNRB_TAPER / shrink) / 2);
  const rnrb = home > 0 ? Math.max(0, Math.min(RNRB * (1 + (+est.transferRNRB || 0)) / shrink, home) - taper) : 0;
  const taxable = Math.max(0, estate - nrb - rnrb);
  const tax = Math.round(taxable * 0.4);
  const potsTax = estate ? Math.round(tax * pots / estate) : 0;
  // pots inherited from someone who dies at 75 or over: the family also pays income tax on what they take out,
  // after inheritance tax, at their own rate (set under Estate; 40% unless you choose)
  const age = end.age + 1, rate = est.heirRate != null ? +est.heirRate : 40;
  const heirTax = age >= 75 ? Math.round(Math.max(0, pots - potsTax) * rate / 100) : 0;
  return { pots: Math.round(pots), rest: Math.round(rest), other: Math.round(other), home: Math.round(home), estate: Math.round(estate), bands: Math.round(nrb + rnrb), tax, heirTax, heirRate: rate, net: Math.round(estate - tax - heirTax), potsTax, age };
}
// The same plan, with your ISAs and savings spent before your pots
export function isasFirst(L, today, dob, T) {
  const sources = { ...T.cfg.sources }, order = [];
  for (const s of T.srcs.filter((x) => x.kind !== 'pot' && x.role !== 'off')) { sources[s.id] = { ...(sources[s.id] || {}), role: 'use', how: 'capital' }; order.push(s.id); }
  for (const s of T.srcs) if (!order.includes(s.id)) order.push(s.id);
  return targetPlan(L, today, dob, { sources, order });
}

// ---------- this tax year: what the plan says against what you've taken
export function thisYear(L, today, T) {
  const y = taxYearOf(today), row = T.rows.find((r) => r.y === y);
  const from = `${y}-04-06`, to = `${y + 1}-04-05`;
  const pots = T.srcs.filter((s) => s.kind === 'pot');
  const items = pots.map((s) => {
    const taken = -L.transactions.filter((t) => t.account === s.id && t.date >= from && t.date <= today && t.amount < 0).reduce((a, t) => a + t.amount, 0);
    const planned = row?.per[s.id]?.cash || 0;
    return { s, taken: toBase(L, taken, currencyOf(L, s.id)), planned, left: Math.max(0, planned - taken) };
  }).filter((x) => x.taken || x.planned);
  const daysLeft = Math.max(0, Math.round((Date.parse(to) - Date.parse(today)) / 86400000));
  const firstEver = pots.every((s) => !L.transactions.some((t) => t.account === s.id && t.amount < 0 && t.date < from));
  const contributing = pots.some((s) => s.a.pension?.status === 'active');
  return { y, label: tyLabel(y), row, items, daysLeft, to, firstEver, contributing, started: T.start <= to };
}

// ---------- the 6 April review: last tax year against the plan saved a year ago, and this year's plan
// A review saves what the plan said for the coming tax year, so next April can be compared with it.
export function snapshotFor(L, today, T, extra = {}) {
  const y = taxYearOf(today), row = T.rows.find((r) => r.y === y) || T.rows[0];
  const inv = T.srcs.filter((s) => s.kind === 'pot' || ['isa', 'investment'].includes(s.a.type));
  return {
    ty: y, date: today, monthly: T.cfg.monthly,
    planned: Object.fromEntries(T.srcs.map((s) => [s.id, row?.per[s.id]?.cash || 0])),
    endBal: Object.fromEntries(T.srcs.map((s) => [s.id, row?.bal[s.id] ?? s.now])),
    startBal: Object.fromEntries(T.srcs.map((s) => [s.id, s.now])),
    invested: inv.map((s) => s.id),
    names: Object.fromEntries(T.srcs.map((s) => [s.id, s.a.name])),
    ...extra,
  };
}
export function reviewYear(L, today, T) {
  const y = taxYearOf(today), reviews = L.settings?.planReviews || [];
  const done = reviews.find((r) => r.ty === y) || null;
  const last = [...reviews].filter((r) => r.ty === y - 1).pop() || null;
  const due = !done && T.start <= `${y + 1}-04-05`;
  let back = null;
  if (last) {
    const from = `${y - 1}-04-06`, to = `${y}-04-05`;
    const ids = Object.keys(last.planned);
    const lines = ids.map((id) => {
      const a = L.accounts.find((x) => x.id === id);
      const taken = a ? toBase(L, -L.transactions.filter((t) => t.account === id && t.date >= from && t.date <= to && t.amount < 0 && !t.transfer).reduce((s, t) => s + t.amount, 0), currencyOf(L, id)) : 0;
      const now = a ? toBase(L, valueOf(L, id, today), currencyOf(L, id)) : 0;
      return { id, name: last.names?.[id] || a?.name || 'Account', planned: last.planned[id] || 0, taken, expected: last.endBal[id] || 0, now, start: last.startBal?.[id] || 0 };
    }).filter((x) => x.planned || x.taken || x.expected || x.now);
    const inv = lines.filter((x) => (last.invested || []).includes(x.id));
    const invNow = inv.reduce((t, x) => t + x.now, 0), invExp = inv.reduce((t, x) => t + x.expected, 0);
    // what the investments themselves did: now, plus what was taken, against where they started
    const invStart = inv.reduce((t, x) => t + x.start, 0), invTaken = inv.reduce((t, x) => t + x.taken, 0);
    const growth = invStart ? (invNow + invTaken - invStart) / invStart : null;
    back = { y: y - 1, label: tyLabel(y - 1), lines, invNow, invExp, growth, fell: growth != null && growth < 0, last };
  }
  return { y, label: tyLabel(y), done, last, due, back, reviews };
}

// ---------- an independent check: the plan as a spreadsheet for an adviser, and one year's tax laid out
// so it can be typed into HMRC's own calculator
const csvCell = (v) => { const s = v == null ? '' : String(v); return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s; };
export function planCSV(L, today, T) {
  const pd = (p) => (p == null ? '' : (Math.round(p) / 100).toFixed(2));
  const out = [];
  const row = (...xs) => out.push(xs.map(csvCell).join(','));
  row("Mark's Finance System: income plan export", today);
  row('All amounts in pounds, in the money of each year unless marked "today\'s money". A guide, not advice.');
  row();
  row('Assumptions');
  row('Target a month after tax (today\'s money)', pd(T.cfg.monthly));
  row('Target rises', T.cfg.growth.mode);
  row('Plan starts', T.start);
  row('Plan ends at age', T.untilAge);
  row('Inflation % a year', T.inflation);
  row('Scottish taxpayer', T.scot ? 'yes' : 'no');
  row('Lump sum allowance left', pd(T.tfcAllowance));
  row();
  row('Guaranteed income', 'Starts', 'A year now', 'Rises % a year');
  for (const x of [...T.finals, ...T.states].filter((x) => x.amount)) row(x.a?.name || 'State Pension', x.from, pd(x.amount), x.inc);
  row();
  row('Pots and accounts', 'Type', 'Value now', 'At the start', 'Used as', 'How', 'Growth %', 'Charges %', 'Tax-free cash', 'Already in drawdown', 'Cost (investments)');
  for (const s of T.srcs) row(s.a.name, s.kind === 'pot' ? 'pension pot' : s.a.type, pd(s.now), pd(s.start), s.role, s.how, s.growth, s.charge ?? '', s.kind === 'pot' ? s.tfcWay : '', s.kind === 'pot' ? pd(s.crysNow) : '', s.gia ? pd(s.costNow ?? s.cost) : '');
  row();
  const ids = T.srcs.map((s) => s.id);
  row('Tax year', 'Age', 'Part of year', 'State Pension', 'Final salary', ...T.srcs.map((s) => `From ${s.a.name}`), ...T.srcs.filter((s) => s.kind === 'pot').map((s) => `${s.a.name} tax-free`),
    'Taxable income', 'Savings interest', 'Dividends', 'Gains', 'Tax', 'After tax', 'Target', 'Short by', 'Costs', ...T.srcs.map((s) => `${s.a.name} at end`), 'Total at end (today\'s money)');
  for (const r of T.rows) {
    const total = ids.reduce((t, id) => t + (r.bal[id] || 0), 0);
    row(r.label, r.age, r.frac.toFixed(2), pd(r.state), pd(r.db), ...ids.map((id) => pd(r.per[id]?.cash || 0)), ...T.srcs.filter((s) => s.kind === 'pot').map((s) => pd(r.per[s.id]?.free || 0)),
      pd(r.other), pd(r.savingsIncome), pd(r.dividends || 0), pd(r.gains || 0), pd(r.tax), pd(r.net), pd(r.target), r.diff < -1200 ? pd(-r.diff) : '', pd(r.cost), ...ids.map((id) => pd(r.bal[id] || 0)), pd(total / r.k));
  }
  return out.join('\r\n') + '\r\n';
}
// One tax year's income tax, step by step, for income you enter (or the plan's for that year)
export function taxSteps(y, { other = 0, savings = 0, dividends = 0, scot = false }) {
  const t = estimateTax(y, { other, savings, dividends, scot });
  const R = t.rates;
  const steps = [{ what: 'Personal allowance', amount: t.personalAllowance, rate: 0 }];
  if (scot) {
    const { limits, rates } = scottishRates(y);
    const names = ['Starter', 'Basic', 'Intermediate', 'Higher', 'Advanced', 'Top'];
    let low = 0;
    for (let i = 0; i < rates.length && t.other.taxable > low; i++) { const hi = limits[i] ?? Infinity; steps.push({ what: `${names[i]} rate`, amount: Math.min(t.other.taxable, hi) - low, rate: rates[i] }); low = hi; }
  } else {
    const at20 = Math.min(t.other.taxable, R.basicBand), at40 = Math.min(Math.max(0, t.other.taxable - R.basicBand), R.higherLimit - R.basicBand), at45 = Math.max(0, t.other.taxable - R.higherLimit);
    if (at20) steps.push({ what: 'Basic rate', amount: at20, rate: R.nonSavings[0] });
    if (at40) steps.push({ what: 'Higher rate', amount: at40, rate: R.nonSavings[1] });
    if (at45) steps.push({ what: 'Additional rate', amount: at45, rate: R.nonSavings[2] });
  }
  for (const st of steps) st.tax = Math.round(st.amount * st.rate);
  return { y, label: tyLabel(y), steps, other: Math.round(t.other.tax), savings: t.savings.tax, dividends: t.dividends.tax, total: Math.round(t.other.tax + t.savings.tax + t.dividends.tax), est: t };
}
