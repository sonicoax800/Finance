// Pensions: pots (defined contribution) and final salary (defined benefit) schemes.
// Pure functions; the screens are in ui-pension.js.
import { accountById, received, parts, categoryTax, currencyOf, toBase } from './ledger.js';
import { valueOf } from './invest.js';

export const PENSION_KINDS = { dc: 'Pension pot', db: 'Final salary' };
export const PENSION_STATUS = { active: 'Paying in', deferred: 'Not paying in', paying: 'Being paid' };
const DAY = 86400000, YEAR = 365.25 * DAY;
const yearsBetween = (a, b) => (Date.parse(b) - Date.parse(a)) / YEAR;

export const pensionAccounts = (L, { closed = false } = {}) => L.accounts.filter((a) => a.type === 'pension' && (closed || !a.closed));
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

// Final salary: how the promised yearly pension has grown between statements
export function dbGrowth(L, id) {
  const st = statements(L, id).filter((v) => v.pension);
  const periods = [];
  const rate = (a, b) => { const y = yearsBetween(a.date, b.date); return y >= 0.5 && a.pension > 0 ? Math.pow(b.pension / a.pension, 1 / y) - 1 : null; };
  for (let i = 1; i < st.length; i++) periods.push({ from: st[i - 1].date, to: st[i].date, start: st[i - 1].pension, end: st[i].pension, change: st[i].pension - st[i - 1].pension, pa: rate(st[i - 1], st[i]) });
  return { st, periods, overall: st.length > 1 ? { ...periods[0], from: st[0].date, start: st[0].pension, end: st[st.length - 1].pension, to: st[st.length - 1].date, change: st[st.length - 1].pension - st[0].pension, pa: rate(st[0], st[st.length - 1]) } : null };
}

// Month-end points for the growth chart, with values in between statements drawn as a straight line
export function growthSeries(L, id, today) {
  const a = accountById(L, id);
  const db = kindOf(a) === 'db';
  const st = statements(L, id).filter((v) => (db ? v.pension : v.value != null));
  if (st.length < 2) return [];
  const key = db ? 'pension' : 'value';
  const end = db ? st[st.length - 1].date : today;
  const flows = db ? [] : pensionFlows(L, id);
  const out = [];
  const [y0, m0] = st[0].date.split('-').map(Number);
  for (let y = y0, m = m0; ; m++) {
    if (m > 12) { m = 1; y++; }
    let d = new Date(Date.UTC(y, m, 0)).toISOString().slice(0, 10);
    if (d > end) d = end;
    let value;
    const j = st.findIndex((s) => s.date >= d);
    if (j === 0) value = st[0][key];
    else if (j > 0) { const a0 = st[j - 1], a1 = st[j]; const f = (Date.parse(d) - Date.parse(a0.date)) / (Date.parse(a1.date) - Date.parse(a0.date)); value = Math.round(a0[key] + (a1[key] - a0[key]) * f); }
    else value = db ? st[st.length - 1][key] : valueOf(L, id, d);
    const paid = db ? null : st[0].value + flows.filter((f) => f.date > st[0].date && f.date <= d).reduce((s, f) => s + f.amount, 0);
    out.push({ date: d, month: d.slice(0, 7), value, paid });
    if (d >= end) break;
  }
  return out;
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
    const db = kindOf(a) === 'db';
    const st = statements(L, a.id);
    const last = st[st.length - 1] || null;
    const g = db ? dbGrowth(L, a.id) : potGrowth(L, a.id);
    const value = db ? (last?.value != null ? last.value : null) : valueOf(L, a.id, today);
    const access = a.pension?.accessDate || '';
    return {
      a, db, last, value, cur: currencyOf(L, a.id), growth: g.overall?.pa ?? null, g,
      yearly: db ? last?.pension || 0 : 0, lump: db ? last?.lump || 0 : 0,
      access, ageAtAccess: ageOn(dob, access),
      stale: !last || (Date.parse(today) - Date.parse(last.date)) / DAY > 400,
    };
  });
  const pots = list.filter((x) => !x.db);
  const finals = list.filter((x) => x.db);
  return {
    list, pots, finals,
    potTotal: pots.reduce((s, x) => s + toBase(L, x.value || 0, x.cur), 0),
    yearlyTotal: finals.reduce((s, x) => s + toBase(L, x.yearly, x.cur), 0),
    cetvTotal: finals.reduce((s, x) => s + toBase(L, x.value || 0, x.cur), 0),
    timeline: list.filter((x) => x.access).sort((p, q) => p.access.localeCompare(q.access)),
  };
}
