// Pensions: pots (defined contribution) and final salary (defined benefit) schemes.
// Pure functions; the screens are in ui-pension.js.
import { accountById, received, parts, categoryTax, currencyOf, toBase, fmtDate } from './ledger.js';
import { valueOf } from './invest.js';

export const PENSION_KINDS = { dc: 'Pension pot', db: 'Final salary', state: 'State Pension' };
const addYears = (iso, n) => { const [y, m, d] = iso.split('-').map(Number); return new Date(Date.UTC(y + n, m - 1, d)).toISOString().slice(0, 10); };
const addMonths = (iso, n) => { const [y, m, d] = iso.split('-').map(Number); return new Date(Date.UTC(y, m - 1 + n, d)).toISOString().slice(0, 10); };
// State Pension age from date of birth (Pensions Acts 2007 and 2014; the rise to 68 may change)
export function spaDate(dob) {
  if (!dob || /^\d{4}$/.test(String(dob))) return null;
  if (dob < '1960-04-06') return addYears(dob, 66);
  if (dob < '1961-03-06') {
    const [y, m, d] = dob.split('-').map(Number);
    // born 6 Apr–5 May 1960: 66 and 1 month; each later month adds one
    let months = (y - 1960) * 12 + (m - 4) + (d >= 6 ? 1 : 0);
    months = Math.min(11, Math.max(1, months));
    return addMonths(addYears(dob, 66), months);
  }
  if (dob < '1977-04-06') return addYears(dob, 67);
  return addYears(dob, 68);
}


export const PENSION_STATUS = { active: 'Paying in', deferred: 'Not paying in', paying: 'Being paid' };
const DAY = 86400000, YEAR = 365.25 * DAY;
const yearsBetween = (a, b) => (Date.parse(b) - Date.parse(a)) / YEAR;

// a partner's pensions are planned separately when planning as a couple
export const pensionAccounts = (L, { closed = false, partner = false } = {}) => L.accounts.filter((a) => a.type === 'pension' && (closed || !a.closed) && (!L.settings?.couple?.on || (a.owner === 'partner') === partner));
export const kindOf = (a) => a.pension?.kind || 'dc';

// Valuations for one pension, oldest first. For a pot: { date, value }. For final salary:
// { date, pension (a year), lump, value (transfer value, if given) }.
export function statements(L, id) {
  return L.valuations.filter((v) => v.account === id).sort((a, b) => a.date.localeCompare(b.date));
}

// Money going into (+) or coming out of (−) a pot, as the provider sees it. Payments you make
// with relief at source are grossed up by a quarter, since the provider adds basic-rate relief.
// Interest and dividends recorded on the account are growth, not money in.
export function pensionFlows(L, id) {
  const a = accountById(L, id);
  const cats = new Map(L.categories.map((c) => [c.id, categoryTax(c)]));
  const out = [];
  for (const t of L.transactions) {
    if (t.to === id && t.account !== id) out.push({ date: t.date, amount: a?.ras ? Math.round(received(t) * 1.25) : received(t) });
    else if (t.account === id && t.to) out.push({ date: t.date, amount: t.amount }); // paid out of the pension
    else if (t.account === id && !t.inv) {
      const income = parts(t).some((p) => ['interest', 'dividend'].includes(cats.get(p.category)));
      if (!income) out.push({ date: t.date, amount: t.amount });
    }
  }
  return out.sort((x, y) => x.date.localeCompare(y.date));
}

// Money-weighted growth a year (like XIRR): the steady rate that turns the starting value plus
// each payment in, less each payment out, into the end value. Null when it can't be found.
export function xirr(flows) {
  if (flows.length < 2) return null;
  const t0 = Date.parse(flows[0].date);
  const npv = (r) => flows.reduce((s, f) => s + f.amount / Math.pow(1 + r, (Date.parse(f.date) - t0) / YEAR), 0);
  let lo = -0.99, hi = 10, flo = npv(lo), fhi = npv(hi);
  if (!isFinite(flo) || !isFinite(fhi) || flo * fhi > 0) return null;
  for (let i = 0; i < 200; i++) {
    const mid = (lo + hi) / 2, f = npv(mid);
    if (Math.abs(f) < 0.5) return mid;
    if (f * flo > 0) { lo = mid; flo = f; } else hi = mid;
  }
  return (lo + hi) / 2;
}

// Growth of a pot between two valuations, allowing for money paid in or out between them
function periodGrowth(start, end, flows) {
  const inside = flows.filter((f) => f.date > start.date && f.date <= end.date);
  const paid = inside.reduce((s, f) => s + f.amount, 0);
  const gain = end.value - start.value - paid;
  const years = yearsBetween(start.date, end.date);
  // Simple return on the money at work (Modified Dietz), and the yearly rate when long enough
  const span = Date.parse(end.date) - Date.parse(start.date) || 1;
  const weighted = inside.reduce((s, f) => s + f.amount * (Date.parse(end.date) - Date.parse(f.date)) / span, 0);
  const base = start.value + weighted;
  const pct = base > 0 ? gain / base : null;
  const pa = years >= 0.45 ? xirr([{ date: start.date, amount: -start.value }, ...inside.map((f) => ({ date: f.date, amount: -f.amount })), { date: end.date, amount: end.value }]) : null;
  return { from: start.date, to: end.date, start: start.value, end: end.value, paid, gain, pct, pa, years };
}

export function potGrowth(L, id) {
  const vals = statements(L, id).filter((v) => v.value != null);
  const flows = pensionFlows(L, id);
  if (!vals.length) return { vals, flows, periods: [], overall: null };
  const periods = [];
  for (let i = 1; i < vals.length; i++) periods.push(periodGrowth(vals[i - 1], vals[i], flows));
  const overall = vals.length > 1 ? periodGrowth(vals[0], vals[vals.length - 1], flows) : null;
  return { vals, flows, periods, overall };
}

// Final salary estimates are quoted for retirement at an age or a date. Only estimates on the
// same basis are compared, since a pension taken at 60 is smaller than the same one at 65.
export const basisKey = (v) => (v.atAge ? 'age:' + v.atAge : v.atDate ? 'date:' + v.atDate : 'npd');
export const basisLabel = (v) => (v.atAge ? `from age ${v.atAge}` : v.atDate ? `from ${fmtDate(v.atDate)}` : 'from the normal pension date');
export function dbGrowth(L, id) {
  const all = statements(L, id).filter((v) => v.pension);
  // The main basis is the one used most often (on a tie, the most recent); others are extras
  const counts = new Map();
  all.forEach((v, i) => { const k = basisKey(v); const c = counts.get(k) || { n: 0, last: 0 }; c.n++; c.last = i; counts.set(k, c); });
  const key = [...counts].sort((a, b) => b[1].n - a[1].n || b[1].last - a[1].last)[0]?.[0] ?? null;
  const st = all.filter((v) => basisKey(v) === key);
  const latest = st[st.length - 1];
  const periods = [];
  const rate = (a, b) => { const y = yearsBetween(a.date, b.date); return y >= 0.45 && a.pension > 0 ? Math.pow(b.pension / a.pension, 1 / y) - 1 : null; };
  for (let i = 1; i < st.length; i++) periods.push({ from: st[i - 1].date, to: st[i].date, start: st[i - 1].pension, end: st[i].pension, change: st[i].pension - st[i - 1].pension, pa: rate(st[i - 1], st[i]) });
  const cetv = statements(L, id).filter((v) => v.value != null);
  const cv = cetv.length > 1 ? { from: cetv[0].date, to: cetv[cetv.length - 1].date, start: cetv[0].value, end: cetv[cetv.length - 1].value,
    pa: yearsBetween(cetv[0].date, cetv[cetv.length - 1].date) >= 0.45 && cetv[0].value > 0 ? Math.pow(cetv[cetv.length - 1].value / cetv[0].value, 1 / yearsBetween(cetv[0].date, cetv[cetv.length - 1].date)) - 1 : null } : null;
  return { all, st, key, latest, periods, cetv, cetvGrowth: cv, overall: st.length > 1 ? { from: st[0].date, start: st[0].pension, end: st[st.length - 1].pension, to: st[st.length - 1].date, change: st[st.length - 1].pension - st[0].pension, pa: rate(st[0], st[st.length - 1]) } : null };
}

// When a final salary pension's latest estimate starts paying
export function dbStartDate(a, latest, dob) {
  if (latest?.atDate) return latest.atDate;
  if (latest?.atAge && dob && !/^\d{4}$/.test(String(dob))) { const [y, m, d] = dob.split('-').map(Number); return new Date(Date.UTC(y + +latest.atAge, m - 1, d)).toISOString().slice(0, 10); }
  return a.pension?.accessDate || '';
}

// Points for the growth charts: values between statements drawn as a straight line.
// step: 'week' or 'month'; from: first date to show.
function pointDates(from, to, step) {
  const out = [];
  if (step === 'week') {
    for (let t = Date.parse(from); ; t += 7 * DAY) { const d = new Date(Math.min(t, Date.parse(to))).toISOString().slice(0, 10); out.push(d); if (d >= to) break; }
  } else {
    let [y, m] = from.split('-').map(Number);
    for (;;) { let d = new Date(Date.UTC(y, m, 0)).toISOString().slice(0, 10); if (d > to) d = to; out.push(d); if (d >= to) break; if (++m > 12) { m = 1; y++; } }
  }
  return out;
}
function interp(st, key, d, after) {
  if (!st.length || d < st[0].date) return null;
  const j = st.findIndex((s) => s.date >= d);
  if (j === 0) return st[0][key];
  if (j > 0) { const a0 = st[j - 1], a1 = st[j]; const f = (Date.parse(d) - Date.parse(a0.date)) / (Date.parse(a1.date) - Date.parse(a0.date)); return Math.round(a0[key] + (a1[key] - a0[key]) * f); }
  return after ? after(d) : st[st.length - 1][key];
}
export const chooseStep = (from, to) => ((Date.parse(to) - Date.parse(from)) / DAY <= 430 ? 'week' : 'month');

export function growthSeries(L, id, today, { from, step } = {}) {
  const a = accountById(L, id);
  const db = kindOf(a) === 'db';
  const st = db ? dbGrowth(L, id).st : statements(L, id).filter((v) => v.value != null);
  if (st.length < 2 && !(st.length === 1 && !db)) return [];
  const end = db ? st[st.length - 1].date : today;
  const start = from && from > st[0].date ? from : st[0].date;
  const flows = db ? [] : pensionFlows(L, id);
  const key = db ? 'pension' : 'value';
  const dates = pointDates(start, end, step || chooseStep(start, end));
  if (dates.length < 2) return [];
  return dates.map((d) => ({
    date: d, value: interp(st, key, d, db ? null : (x) => valueOf(L, id, x)),
    paid: db ? null : st[0].value + flows.filter((f) => f.date > st[0].date && f.date <= d).reduce((s, f) => s + f.amount, 0),
  }));
}

// Every pot on one chart: a value per pot per point (null before a pot's first valuation)
export function potsSeries(L, ids, today, from) {
  const sts = ids.map((id) => statements(L, id).filter((v) => v.value != null));
  const firsts = sts.filter((s) => s.length).map((s) => s[0].date).sort();
  if (!firsts.length) return { dates: [], lines: [] };
  const start = from && from > firsts[0] ? from : firsts[0];
  const dates = pointDates(start, today, chooseStep(start, today));
  return { dates, lines: ids.map((id, k) => dates.map((d) => interp(sts[k], 'value', d, (x) => valueOf(L, id, x)))) };
}

// Change since the valuation before the latest one
export function lastMove(L, id) {
  const st = statements(L, id).filter((v) => v.value != null);
  if (st.length < 2) return null;
  const a = st[st.length - 2], b = st[st.length - 1];
  const paid = pensionFlows(L, id).filter((f) => f.date > a.date && f.date <= b.date).reduce((s, f) => s + f.amount, 0);
  const gain = b.value - a.value - paid;
  return { from: a.date, to: b.date, gain, pct: a.value ? gain / a.value : null };
}

// Age on a date, from a date of birth (or a birth year, taken as 1 July)
export function ageOn(dob, date) {
  if (!dob || !date) return null;
  const b = /^\d{4}$/.test(String(dob)) ? `${dob}-07-01` : dob;
  const [by, bm, bd] = b.split('-').map(Number), [y, m, d] = date.split('-').map(Number);
  return y - by - (m < bm || (m === bm && d < bd) ? 1 : 0);
}
// Normal minimum pension age: 55, rising to 57 on 6 April 2028 (unless a scheme gives a protected age)
export function earliestAccess(dob) {
  if (!dob || /^\d{4}$/.test(String(dob))) return null;
  const [y, m, d] = dob.split('-').map(Number);
  const at = (age) => new Date(Date.UTC(y + age, m - 1, d)).toISOString().slice(0, 10);
  const at55 = at(55);
  return at55 < '2028-04-06' ? { date: at55, age: 55, window: at(57) > '2028-04-06' ? '2028-04-05' : null } : { date: at(57), age: 57 };
}

// Everything for the Pensions screen
export function pensionSummary(L, today, dob) {
  const list = pensionAccounts(L).map((a) => {
    if (kindOf(a) === 'state') {
      const st = statements(L, a.id).filter((v) => v.pension); const last = st[st.length - 1] || null;
      const access = a.pension?.accessDate || spaDate(typeof dob === 'string' && !/^\d{4}$/.test(dob) ? dob : null) || '';
      return { a, state: true, db: false, last, value: null, cur: currencyOf(L, a.id), yearly: last?.pension || 0, lump: 0, access, ageAtAccess: ageOn(dob, access), stale: !last, growth: null, g: null, basis: 'from State Pension age' };
    }
    const db = kindOf(a) === 'db';
    const st = statements(L, a.id);
    const last = st[st.length - 1] || null;
    const g = db ? dbGrowth(L, a.id) : potGrowth(L, a.id);
    const value = db ? ([...st].reverse().find((v) => v.value != null)?.value ?? null) : valueOf(L, a.id, today);
    const dbg = db ? g : null;
    const access = db ? dbStartDate(a, dbg.latest, dob) : a.pension?.accessDate || '';
    return {
      a, db, last, value, cur: currencyOf(L, a.id), growth: g.overall?.pa ?? null, g,
      yearly: db ? dbg.latest?.pension || 0 : 0, lump: db ? dbg.latest?.lump || 0 : 0, basis: db && dbg.latest ? basisLabel(dbg.latest) : '',
      cetv: db ? dbg.cetv[dbg.cetv.length - 1] || null : null,
      access, ageAtAccess: ageOn(dob, access),
      stale: !last || (Date.parse(today) - Date.parse(last.date)) / DAY > 400,
    };
  });
  const pots = list.filter((x) => !x.db && !x.state);
  const finals = list.filter((x) => x.db);
  const states = list.filter((x) => x.state);
  return {
    list, pots, finals, states, stateYearly: states.reduce((s, x) => s + x.yearly, 0),
    potTotal: pots.reduce((s, x) => s + toBase(L, x.value || 0, x.cur), 0),
    yearlyTotal: finals.reduce((s, x) => s + toBase(L, x.yearly, x.cur), 0),
    cetvTotal: finals.reduce((s, x) => s + toBase(L, x.value || 0, x.cur), 0),
    timeline: list.filter((x) => x.access).sort((p, q) => p.access.localeCompare(q.access)),
  };
}
