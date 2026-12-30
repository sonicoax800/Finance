// Will the income plan last? The plan run on real UK history and on random runs built from it.
// Everything here is worked out on the device; nothing is sent anywhere.
import { HIST_FROM, HIST_TO, SHARES, GILTS, CASH, INFL } from './history-uk.js';
import { targetPlan, targetSettings, clearPlanCache, STATE_TESTS } from './target.js';
import { partnerView, coupleSettings, coupleOn } from './couple.js';
import { lifePeople, deathAge } from './life.js';
import { pensionAccounts, kindOf } from './pension.js';

export const ODDS_DEFAULT = { age: 90, conf: 90, show: 'pct', mode: 'age', runs: 1000, guard: { on: false, cut: 10, floor: null, up: true, upPct: 10 } };
export const CONFS = [80, 90, 95];
const N_HIST = HIST_TO - HIST_FROM + 1;

export function oddsSettings(L) {
  const c = L.settings?.odds || {};
  return { ...ODDS_DEFAULT, ...c, guard: { ...ODDS_DEFAULT.guard, ...(c.guard || {}) } };
}

// a small seeded random number generator, so the same futures come back each time and comparisons are fair
function rng(seed) {
  let a = seed >>> 0;
  return () => { a = (a + 0x6d2b79f5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}
const slice = (from, len) => {
  const p = { shares: [], gilts: [], cash: [], infl: [] };
  for (let i = 0; i < len; i++) { const j = (from + i) % N_HIST; p.shares.push(SHARES[j]); p.gilts.push(GILTS[j]); p.cash.push(CASH[j]); p.infl.push(INFL[j]); }
  return p;
};
// Random futures: runs of 5 real years in a row, picked at random and joined, so a bad year keeps the
// inflation and interest rates that came with it
export function randomPaths(n, len, seed = 20261229, block = 5) {
  const r = rng(seed), out = [];
  for (let k = 0; k < n; k++) {
    const p = { shares: [], gilts: [], cash: [], infl: [] };
    while (p.shares.length < len) {
      const s = slice(Math.floor(r() * N_HIST), Math.min(block, len - p.shares.length));
      for (const key of Object.keys(p)) p[key].push(...s[key]);
    }
    out.push(p);
  }
  return out;
}
// Every start year with a full run of history after it
export function historyPaths(len) {
  const out = [];
  for (let y = HIST_FROM; y + len - 1 <= HIST_TO; y++) out.push({ year: y, ...slice(y - HIST_FROM, len) });
  return out;
}

const pctl = (xs, p) => { if (!xs.length) return 0; const s = [...xs].sort((a, b) => a - b); return s[Math.min(s.length - 1, Math.max(0, Math.floor(p * (s.length - 1) + 0.5)))]; };
const invested = (s) => s.kind === 'pot' || ['isa', 'investment'].includes(s.a.type);

// One run of the plan on one path, boiled down to what the screens need
function one(L, today, dob, opts, path) {
  const T = targetPlan(L, today, dob, { ...opts.override, monthly: opts.monthly, untilAge: opts.age, path, guard: opts.guard });
  const real = T.rows.map((r) => Object.values(r.bal).reduce((a, v) => a + v, 0) / r.k);
  const full = T.rows.filter((r) => r.frac > 0.99);
  const lowMonth = full.length ? Math.min(...full.map((r) => r.net / 12 / r.k)) : 0;
  const avgMonth = full.length ? full.reduce((t, r) => t + r.net / 12 / r.k, 0) / full.length : 0;
  // another way of taking your money: "lasts" means your own target is still met every year
  const drawn = T.cfg?.draw && T.cfg.draw.kind !== 'target';
  const metAll = drawn ? T.rows.every((r) => r.net >= (r.want ?? r.target) + (r.oneOff || 0) - 1200 * r.k) : null;
  return { ok: drawn ? metAll && !T.short.length : !T.short.length, avgMonth, shortAge: T.firstShort?.age ?? null, left: T.leftReal, real, cutYears: T.cutYears, upYears: T.upYears, lowMonth };
}

// What everything needs to run: the plan's settings, the guardrail baseline, the length in years
export function prepare(L, today, dob, o = {}) {
  const os = { ...oddsSettings(L), ...o, guard: { ...oddsSettings(L).guard, ...(o.guard || {}) } };
  const cfg = targetSettings(L);
  const monthly = o.monthly ?? cfg.monthly;
  const T0 = targetPlan(L, today, dob, { ...(o.override || {}), monthly, untilAge: os.age });
  if (T0.needDob) return { needDob: true };
  const len = T0.rows.length;
  const ids = T0.srcs.filter(invested).map((s) => s.id);
  const base = T0.rows.map((r) => ids.reduce((t, id) => t + (r.bal[id] || 0), 0) / r.k);
  const guard = os.guard.on ? { cut: os.guard.cut, floor: os.guard.floor ?? Math.round(monthly * 0.9), up: os.guard.up, upPct: os.guard.upPct, base } : null;
  return { os, monthly, len, guard, T0, ages: T0.rows.map((r) => r.age), override: o.override || {}, age: os.age };
}

// The chance the plan lasts, and the spread of outcomes, over random futures
export function odds(L, today, dob, o = {}) {
  const P = prepare(L, today, dob, o);
  if (P.needDob) return P;
  const n = o.runs ?? P.os.runs;
  const paths = randomPaths(n, P.len, o.seed);
  const runs = paths.map((p) => one(L, today, dob, P, p));
  const ok = runs.filter((r) => r.ok).length;
  const fails = runs.filter((r) => !r.ok);
  const fan = P.ages.map((age, i) => {
    const xs = runs.map((r) => r.real[i]);
    return { age, p10: pctl(xs, 0.1), p50: pctl(xs, 0.5), p90: pctl(xs, 0.9) };
  });
  // the bad case: the run at the 10th percentile of money left
  const byLeft = [...runs].sort((a, b) => a.left - b.left);
  const bad = byLeft[Math.floor(n * 0.1)];
  return {
    n, ok, pct: Math.round((ok / n) * 100), age: P.age, monthly: P.monthly, ages: P.ages,
    shortAt: fails.length ? Math.round(fails.reduce((t, r) => t + (r.shortAge ?? 0), 0) / fails.length) : null,
    fan, left: { p10: pctl(runs.map((r) => r.left), 0.1), p50: pctl(runs.map((r) => r.left), 0.5), p90: pctl(runs.map((r) => r.left), 0.9) },
    bad: { shortAge: bad.shortAge, lowMonth: bad.lowMonth, cutYears: bad.cutYears },
    cutYears: Math.round(pctl(runs.map((r) => r.cutYears), 0.5)), upYears: Math.round(pctl(runs.map((r) => r.upYears), 0.5)),
    lowMonth: pctl(runs.map((r) => r.lowMonth), 0.1), typMonth: pctl(runs.map((r) => r.avgMonth), 0.5),
    badIncome: oneRows(L, today, dob, P, paths[runs.indexOf(bad)]),
    guard: P.guard ? { ...P.os.guard, floor: P.guard.floor } : null,
  };
}
// Income each year on one path, in today's money, for the bar chart
function oneRows(L, today, dob, P, path) {
  const T = targetPlan(L, today, dob, { ...P.override, monthly: P.monthly, untilAge: P.age, path, guard: P.guard });
  return T.rows.map((r) => ({ age: r.age, month: Math.round(r.net / 12 / r.k / Math.max(r.frac, 0.01)), want: Math.round((r.want ?? r.target) / 12 / r.k / Math.max(r.frac, 0.01)), guarded: r.guarded, short: r.diff < -1200 }));
}

// The most a month that still lasts in at least `conf`% of futures
export function safeAmount(L, today, dob, conf = 90, o = {}) {
  const P0 = prepare(L, today, dob, o);
  if (P0.needDob) return P0;
  const n = Math.min(o.runs ?? 400, P0.os.runs);
  const paths = randomPaths(n, P0.len, o.seed);
  const pass = (m) => {
    const P = prepare(L, today, dob, { ...o, monthly: m });
    let ok = 0, need = Math.ceil((conf / 100) * n);
    for (let k = 0; k < n; k++) { if (one(L, today, dob, P, paths[k]).ok) ok++; if (ok >= need) return true; if (ok + (n - k - 1) < need) return false; }
    return ok >= need;
  };
  let lo = 0, hi = Math.max(P0.monthly * 2, 100000);
  for (let i = 0; i < 14 && hi - lo > 2500; i++) { const m = (lo + hi) / 2; if (pass(m)) lo = m; else hi = m; }
  return { conf, monthly: Math.floor(lo / 1000) * 1000, target: P0.monthly, runs: n };
}

// Every start year since 1900
export function history(L, today, dob, o = {}) {
  const P = prepare(L, today, dob, o);
  if (P.needDob) return P;
  const years = historyPaths(P.len).map((p) => {
    const r = one(L, today, dob, P, p);
    const sh5 = p.shares.slice(0, 5).reduce((t, x) => t * (1 + x), 1) - 1;
    const in10 = Math.pow(p.infl.slice(0, 10).reduce((t, x) => t * (1 + x), 1), 1 / Math.min(10, p.infl.length)) - 1;
    return { year: p.year, ok: r.ok, shortAge: r.shortAge, left: r.left, shares5: sh5, infl10: in10 };
  });
  return { len: P.len, age: P.age, years, ok: years.filter((y) => y.ok).length, worst: years.filter((y) => !y.ok).sort((a, b) => a.shortAge - b.shortAge || a.year - b.year).slice(0, 5) };
}

// What would change the odds most, each tried on its own on the same futures
export function levers(L, today, dob, o = {}) {
  const P = prepare(L, today, dob, o);
  if (P.needDob) return P;
  const n = Math.min(o.runs ?? 500, P.os.runs);
  const paths = randomPaths(n, P.len, o.seed);
  const rate = (x = {}) => {
    const Q = prepare(L, today, dob, { ...o, ...x, override: { ...(o.override || {}), ...(x.override || {}) }, guard: { ...P.os.guard, ...(x.guard || {}) } });
    const rs = paths.map((p) => one(L, today, dob, Q, p));
    return { pct: Math.round((rs.filter((r) => r.ok).length / n) * 100), left: pctl(rs.map((r) => r.left), 0.5) };
  };
  const now = rate();
  const cfg = targetSettings(L), T0 = P.T0;
  const out = [];
  const pots = T0.srcs.filter((s) => s.kind === 'pot');
  const inv = T0.srcs.filter((s) => !s.cashLike);
  const srcOver = (fn) => { const so = { ...(cfg.sources || {}) }; for (const s of T0.srcs) { const v = fn(s); if (v) so[s.id] = { ...(so[s.id] || {}), ...v }; } return { sources: so }; };
  const m = P.monthly, f = (p) => '£' + Math.round(p / 100).toLocaleString('en-GB');
  if (!P.os.guard.on) out.push({ id: 'guard', name: 'Add guardrails', note: `Spend ${P.os.guard.cut}% less in a year after investments fall, never below ${f(Math.round(m * 0.9))} a month.`, act: 'guard', ...rate({ guard: { on: true } }) });
  const less = Math.max(0, m - 20000);
  out.push({ id: 'less', name: `Start at ${f(less)} a month`, note: `${f(m - less)} a month less, every year.`, act: 'monthly', value: less, ...rate({ monthly: less }) });
  if (cfg.shape.kind !== 'step') {
    const later = Math.round((m * 0.85) / 5000) * 5000;
    out.push({ id: 'step', name: 'Spend more early, less from 75', note: `${f(m)} until 75, then ${f(later)}. Your guaranteed pensions cover more of it by then.`, act: 'step', value: later, ...rate({ override: { shape: { kind: 'step', age: 75, later } } }) });
  }
  if (pots.length > 1) {
    const small = [...pots].sort((a, b) => a.now - b.now)[0];
    if (small.role !== 'off') out.push({ id: 'reserve', name: `Keep ${small.a.name} in reserve`, note: 'Leave it invested and untouched, as a back-up.', act: 'reserve', value: small.id, ...rate({ override: srcOver((s) => (s.id === small.id ? { role: 'off' } : null)) }) });
    else out.push({ id: 'reserve', name: `Use ${small.a.name} as well`, note: 'Take from it when needed, instead of keeping it in reserve.', act: 'useReserve', value: small.id, ...rate({ override: srcOver((s) => (s.id === small.id ? { role: 'use', how: 'need' } : null)) }) });
  }
  if (inv.length) {
    out.push({ id: 'more', name: 'More shares in your investments', note: 'All in shares: usually more left, but bad early years hurt more.', act: 'mix', value: 100, ...rate({ override: srcOver((s) => (!s.cashLike ? { shares: 100 } : null)) }) });
    out.push({ id: 'fewer', name: 'Fewer shares in your investments', note: '40% shares, 60% gilts: steadier, but less growth.', act: 'mix', value: 40, ...rate({ override: srcOver((s) => (!s.cashLike ? { shares: 40 } : null)) }) });
  }
  for (const x of out) x.gain = x.pct - now.pct;
  out.sort((a, b) => b.gain - a.gain || b.left - a.left);
  return { now, levers: out, runs: n };
}

// An annuity in place of drawdown for one pot: the same futures, each way, side by side.
// args: { id, rates: { level, rpi } per £100 a year, runs, age, guard }
export function annuityCompare(L, today, dob, args = {}) {
  const runs = args.runs ?? 400, base = { age: args.age, guard: args.guard, runs, seed: args.seed };
  const ways = [
    ['plan', 'Your plan, all drawdown', null],
    ['level', 'All annuity, level', { id: args.id, pct: 100, type: 'level', rate: args.rates.level }],
    ['rpi', 'All annuity, rising with prices', { id: args.id, pct: 100, type: 'rpi', rate: args.rates.rpi }],
    ['half', 'Half annuity (level), half drawdown', { id: args.id, pct: 50, type: 'level', rate: args.rates.level }],
  ];
  const out = ways.map(([key, name, annuity]) => {
    const override = annuity ? { annuity } : {};
    const O = odds(L, today, dob, { ...base, override });
    if (O.needDob) return { key, name, needDob: true };
    const T = targetPlan(L, today, dob, { ...override, untilAge: O.age });
    const first = T.rows.find((r) => r.frac > 0.5) || T.rows[0];
    return { key, name, pct: O.pct, left: O.left.p50, leftBad: O.left.p10, ann: T.ann ? { ...T.ann, monthly: Math.round(T.ann.annual / 12) } : null,
      firstMonth: first ? Math.round(first.net / 12 / first.k / Math.max(first.frac, 0.01)) : 0, estate: Math.round(T.leftReal) };
  });
  return { ways: out, runs };
}

// Ways of taking your money, each on the same futures: your target, with guardrails, a % of your pots, spread over your years
export function waysCompare(L, today, dob, args = {}) {
  const runs = args.runs ?? 400, base = { age: args.age, runs, seed: args.seed };
  const g = { ...(args.guard || {}), on: true };
  const ways = [
    ['target', { guard: { on: false }, override: { draw: null } }],
    ['guard', { guard: g, override: { draw: null } }],
    ['pct', { guard: { on: false }, override: { draw: { kind: 'pct', pct: args.pct ?? 4 } } }],
    ['years', { guard: { on: false }, override: { draw: { kind: 'years', real: args.real ?? 2 } } }],
  ];
  const out = ways.map(([key, o]) => {
    const O = odds(L, today, dob, { ...base, ...o });
    if (O.needDob) return { key, needDob: true };
    return { key, pct: O.pct, typ: O.typMonth, low: O.lowMonth, left: O.left.p50, bad: O.badIncome };
  });
  return { ways: out, runs };
}

// Putting off the State Pension by 0 to 3 years, for as long as you live, on the same futures
export function deferCompare(L, today, dob, args = {}) {
  const runs = Math.min(args.runs ?? 300, 400);
  return { ways: [0, 1, 2, 3].map((n) => { const O = lifeOdds(L, today, dob, { ...args, runs, override: { ...(args.override || {}), defer: n } }); return { n, pct: O.pct, needDob: O.needDob }; }), runs };
}

// The State Pension tests: your plan as it is, then with the changes you ticked, on the same futures
export function stateTests(L, today, dob, args = {}) {
  const runs = args.runs ?? 300, base = { age: args.age, guard: args.guard, runs, seed: args.seed };
  const pick = Object.fromEntries(Object.keys(STATE_TESTS).filter((k) => args.pick?.[k]).map((k) => [k, true]));
  const way = (t) => {
    const o = { ...base, override: { stateTest: t } };
    const O = odds(L, today, dob, o);
    if (O.needDob) return { needDob: true };
    const S = safeAmount(L, today, dob, args.conf ?? 90, { ...o, runs: Math.min(runs, 200) });
    const T = targetPlan(L, today, dob, { stateTest: t, untilAge: O.age });
    const first = T.rows.find((r) => r.state > 0);
    return { pct: O.pct, safe: S.monthly, left: O.left.p50, stateFrom: first ? first.age : null, stateYear: first ? Math.round(first.state / first.k / Math.max(first.frac, 0.01)) : 0 };
  };
  const now = way({});
  if (now.needDob) return now;
  return { now, test: Object.keys(pick).length ? way(pick) : null, pick, runs };
}

// For as long as you live: each future also picks when you die (and your partner, planning as a couple),
// from the life tables. Both plans run on the same calendar years of the same futures.
const sub = (p, from, len) => ({ shares: p.shares.slice(from, from + len), gilts: p.gilts.slice(from, from + len), cash: p.cash.slice(from, from + len), infl: p.infl.slice(from, from + len) });
// the share of futures where money still lasts at each age (a failure age of null: it never ran short)
const curveOf = (ages, fails) => ages.filter((a, i) => i === 0 || a % 5 === 0 || i === ages.length - 1).map((age) => ({ age, pct: Math.round((fails.filter((f) => f == null || f > age).length / fails.length) * 100) }));
export function lifeOdds(L, today, dob, args = {}) {
  const people = lifePeople(L);
  if (!people.me) return { needDob: true };
  const n = Math.min(args.runs ?? 500, 1000), AGE = 105;
  const r = rng((args.seed ?? 20261229) + 77);
  const P = prepare(L, today, dob, { ...args, age: AGE });
  if (P.needDob || !P.len) return { needDob: true };
  const c = coupleSettings(L);
  const couple = coupleOn(L) && people.them;
  if (!couple) {
    const paths = randomPaths(n, P.len, args.seed);
    let ok = 0; const deaths = [], fails = [];
    for (const path of paths) {
      const x = one(L, today, dob, P, path), d = deathAge(people.me, today, r());
      deaths.push(d); fails.push(x.shortAge);
      if (x.shortAge == null || x.shortAge > d) ok++;
    }
    return { n, pct: Math.round((ok / n) * 100), couple: false, medianDeath: pctl(deaths, 0.5), curve: curveOf(P.ages, fails) };
  }
  const PV = partnerView(L);
  const Q = prepare(PV, today, c.dob, { ...args, age: AGE, override: {} });
  if (Q.needDob || !Q.len) return { needDob: true, partner: true };
  const y0m = P.T0.rows[0].y, y0p = Q.T0.rows[0].y, base = Math.min(y0m, y0p);
  const len = Math.max(y0m + P.len, y0p + Q.len) - base;
  const paths = randomPaths(n, len, args.seed);
  const after = Math.max(0.3, Math.min(1, (c.after ?? 67) / 100));
  const spousePct = (LL) => { const dbs = pensionAccounts(LL).filter((a) => kindOf(a) === 'db'); return dbs.length ? dbs.reduce((t, a) => t + (parseFloat(a.pension?.spouse) || 0), 0) / dbs.length / 100 : 0; };
  const spM = spousePct(L), spP = spousePct(PV);
  let okAll = 0, okBoth = 0, meFirst = 0, meFirstOk = 0, themFirst = 0, themFirstOk = 0;
  const TOL = 2400, fails = [];
  for (const path of paths) {
    const Tm = targetPlan(L, today, dob, { ...P.override, monthly: P.monthly, untilAge: AGE, path: sub(path, y0m - base, P.len), guard: P.guard });
    const Tp = targetPlan(PV, today, c.dob, { monthly: Q.monthly, untilAge: AGE, path: sub(path, y0p - base, Q.len), guard: Q.guard });
    const dM = deathAge(people.me, today, r()), dP = deathAge(people.them, today, r());
    const byM = new Map(Tm.rows.map((x) => [x.y, x])), byP = new Map(Tp.rows.map((x) => [x.y, x]));
    const ageM0 = Tm.rows[0].age - (Tm.rows[0].y - base), ageP0 = Tp.rows[0].age - (Tp.rows[0].y - base);
    let bothOk = true, survOk = true, first = null, pool = 0, failAt = null;
    // for the chart: when the household's money would run short if both lived on
    for (let i = 0; i < len && failAt == null; i++) { const m = byM.get(base + i), p = byP.get(base + i); if (((m ? m.net - m.target : 0) + (p ? p.net - p.target : 0)) < -TOL * (m?.k ?? 1)) failAt = ageM0 + i; }
    for (let i = 0; i < len; i++) {
      const y = base + i, aM = ageM0 + i, aP = ageP0 + i;
      const liveM = aM <= dM, liveP = aP <= dP;
      if (!liveM && !liveP) break;
      const m = byM.get(y), p = byP.get(y);
      const ret = 0.6 * (path.shares[i] ?? 0) + 0.4 * (path.gilts[i] ?? 0);
      if (liveM && liveP) {
        if (((m ? m.net - m.target : 0) + (p ? p.net - p.target : 0)) < -TOL * ((m?.k ?? 1))) bothOk = false;
        continue;
      }
      if (!first) {
        first = liveM ? 'them' : 'me';
        const dead = first === 'me' ? byM.get(y - 1) || m : byP.get(y - 1) || p;
        pool = dead ? Object.values(dead.bal || {}).reduce((t, v) => t + v, 0) : 0;
      }
      const surv = first === 'me' ? p : m, deadRow = first === 'me' ? m : p;
      const want = Math.round(after * ((m?.target ?? 0) + (p?.target ?? 0)));
      const spouse = deadRow ? Math.round((deadRow.db - (deadRow.ann || 0)) * (first === 'me' ? spM : spP)) : 0;
      const need = want - (surv?.net ?? 0) - spouse;
      pool = pool * (1 + ret) - need;
      if (pool < -TOL) survOk = false;
    }
    if (bothOk) okBoth++;
    if (first === 'me') { meFirst++; if (bothOk && survOk) meFirstOk++; }
    if (first === 'them') { themFirst++; if (bothOk && survOk) themFirstOk++; }
    if (bothOk && survOk) okAll++;
    fails.push(failAt);
  }
  const pc = (a, b) => (b ? Math.round((a / b) * 100) : null);
  return { n, couple: true, curve: curveOf(P.ages, fails), pct: pc(okAll, n), both: pc(okBoth, n), meFirst: pc(meFirstOk, meFirst), themFirst: pc(themFirstOk, themFirst), after: Math.round(after * 100) };
}

// One call for the worker
export function runJob(job, L, today, dob, args) {
  clearPlanCache();
  if (job === 'odds') return odds(L, today, dob, args);
  if (job === 'safe') return Object.fromEntries((args.confs || CONFS).map((c) => [c, safeAmount(L, today, dob, c, args)]));
  if (job === 'history') return history(L, today, dob, args);
  if (job === 'levers') return levers(L, today, dob, args);
  if (job === 'annuity') return annuityCompare(L, today, dob, args);
  if (job === 'defer') return deferCompare(L, today, dob, args);
  if (job === 'ways') return waysCompare(L, today, dob, args);
  if (job === 'stateTests') return stateTests(L, today, dob, args);
  if (job === 'life') return lifeOdds(L, today, dob, args);
  if (job === 'partnerOdds') { const c = coupleSettings(L); return c.dob ? odds(partnerView(L), today, c.dob, args) : { needDob: true }; }
  throw new Error('unknown job ' + job);
}
