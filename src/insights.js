// Insights: the monthly review, subscriptions, spending trends and what-if sums. Pure functions.
import { accountById, parts, categoryName, toBase, currencyOf, payeeKey, inNetWorth, addFrequency } from './ledger.js';
import { valueOf, netWorthSeries } from './invest.js';
import { amortise } from './plan.js';

const DAY = 86400000;
const monthStart = (k) => `${k}-01`;
const monthEnd = (k) => { const [y, m] = k.split('-').map(Number); return new Date(Date.UTC(y, m, 0)).toISOString().slice(0, 10); };
export const prevMonth = (k, n = 1) => { const [y, m] = k.split('-').map(Number); const d = new Date(Date.UTC(y, m - 1 - n, 1)); return d.toISOString().slice(0, 7); };
const median = (xs) => { const s = [...xs].sort((a, b) => a - b); const m = s.length >> 1; return s.length ? (s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2) : 0; };

// Money in and out of your accounts (transfers between them don't count), by category
export function totals(L, from, to) {
  let inn = 0, out = 0;
  const cats = new Map();
  for (const t of L.transactions) {
    if (t.to || t.inv || t.date < from || t.date > to) continue;
    const a = accountById(L, t.account);
    if (!a || a.type === 'pension' || a.type === 'property' || a.type === 'vehicle') continue;
    for (const p of parts(t)) {
      const v = toBase(L, p.amount, currencyOf(L, t.account));
      if (v >= 0) inn += v; else out -= v;
      if (v < 0) { const n = (categoryName(L, p.category) || 'Uncategorised').split(':')[0].trim(); cats.set(n, (cats.get(n) || 0) - v); }
    }
  }
  return { in: inn, out, net: inn - out, cats };
}

// ---------- monthly review ----------
export function monthlyReview(L, month, today) {
  const from = monthStart(month), to = monthEnd(month) < today ? monthEnd(month) : today;
  const cur = totals(L, from, to);
  const last = totals(L, monthStart(prevMonth(month)), monthEnd(prevMonth(month)));
  const lastYear = totals(L, monthStart(prevMonth(month, 12)), monthEnd(prevMonth(month, 12)));
  const catRows = [...cur.cats].map(([name, v]) => ({ name, v, last: last.cats.get(name) || 0, lastYear: lastYear.cats.get(name) || 0 }))
    .sort((a, b) => b.v - a.v);
  // the month's biggest payments, and unusual ones (new payees, or far above that payee's usual)
  const hist = new Map();
  const yearAgo = monthStart(prevMonth(month, 12));
  for (const t of L.transactions) {
    if (t.to || t.inv || t.amount >= 0 || t.date >= from || t.date < yearAgo) continue;
    const k = payeeKey(t.payee); if (!k) continue;
    (hist.get(k) || hist.set(k, []).get(k)).push(-t.amount);
  }
  const monthTx = L.transactions.filter((t) => !t.to && !t.inv && t.amount < 0 && t.date >= from && t.date <= to && accountById(L, t.account)?.type !== 'pension');
  const biggest = [...monthTx].sort((a, b) => a.amount - b.amount).slice(0, 5);
  const unusual = monthTx.filter((t) => {
    const h = hist.get(payeeKey(t.payee));
    if (!h) return -t.amount >= 5000; // a new payee, £50 or more
    return h.length >= 3 && -t.amount > Math.max(2 * median(h), median(h) + 2000);
  }).sort((a, b) => a.amount - b.amount).slice(0, 6).map((t) => ({ t, usual: hist.get(payeeKey(t.payee)) ? Math.round(median(hist.get(payeeKey(t.payee)))) : null }));
  // net worth change over the month
  const nw = netWorthSeries(L, to);
  const nwEnd = nw.find((p) => p.month === month)?.value ?? null;
  const nwStart = nw.find((p) => p.month === prevMonth(month))?.value ?? null;
  const rises = subscriptions(L, to).filter((x) => x.rise && x.last.date >= from && x.last.date <= to);
  return {
    month, from, to, cur, last, lastYear, catRows, biggest, unusual, rises,
    saved: cur.net, rate: cur.in > 0 ? cur.net / cur.in : null,
    netWorth: nwEnd, netWorthChange: nwEnd != null && nwStart != null ? nwEnd - nwStart : null,
  };
}

// ---------- subscriptions and regular payments ----------
const GAPS = [['weekly', 6, 8, 52], ['monthly', 26, 35, 12], ['quarterly', 84, 98, 4], ['yearly', 350, 380, 1]];
export function subscriptions(L, today) {
  const since = new Date(Date.parse(today) - 800 * DAY).toISOString().slice(0, 10);
  const groups = new Map();
  for (const t of L.transactions) {
    if (t.to || t.inv || t.amount >= 0 || t.date < since || t.date > today) continue;
    const k = `${t.account}|${payeeKey(t.payee)}`; if (!payeeKey(t.payee)) continue;
    (groups.get(k) || groups.set(k, []).get(k)).push(t);
  }
  const out = [];
  for (const list0 of groups.values()) {
    const list = list0.sort((a, b) => a.date.localeCompare(b.date)).filter((t, i, a) => !i || a[i - 1].date !== t.date);
    if (list.length < 2) continue;
    const gaps = list.slice(1).map((t, i) => (Date.parse(t.date) - Date.parse(list[i].date)) / DAY);
    const g = median(gaps.slice(-6));
    const f = GAPS.find(([, lo, hi]) => g >= lo && g <= hi);
    if (!f) continue;
    const [freq, lo, hi, perYear] = f;
    const recent = gaps.slice(-6);
    if (recent.filter((x) => x >= lo - 3 && x <= hi + 3).length < Math.ceil(recent.length * 0.75)) continue;
    if (list.length < (freq === 'yearly' ? 2 : 3)) continue;
    const last = list[list.length - 1];
    if ((Date.parse(today) - Date.parse(last.date)) / DAY > g * 1.6 + 5) continue; // stopped
    const amts = list.slice(-3).map((t) => -t.amount);
    const typical = median(amts);
    if (amts.some((a) => Math.abs(a - typical) > typical * 0.2)) continue; // too variable to be a subscription
    // a price rise: the latest payment is higher than the one before by 1p or more, and stays up
    const prev = list.length > 1 ? -list[list.length - 2].amount : null;
    const yearBefore = list.find((t) => (Date.parse(last.date) - Date.parse(t.date)) / DAY >= 330 && (Date.parse(last.date) - Date.parse(t.date)) / DAY <= 400);
    const rise = prev != null && -last.amount > prev ? { from: prev, to: -last.amount, pct: (-last.amount - prev) / prev } : null;
    const yearRise = yearBefore && -last.amount > -yearBefore.amount ? (-last.amount - -yearBefore.amount) / -yearBefore.amount : null;
    let next = last.date;
    const anchor = +last.date.slice(8);
    do { next = addFrequency(next, freq, anchor); } while (next <= today);
    const scheduled = L.schedules.some((s) => s.next && !s.done && s.template.account === last.account && payeeKey(s.template.payee) === payeeKey(last.payee));
    out.push({ payee: last.payee, account: last.account, category: last.category, freq, last, amount: -last.amount, yearly: Math.round(-last.amount * perYear), next, rise, yearRise, scheduled, count: list.length });
  }
  return out.sort((a, b) => b.yearly - a.yearly);
}

// ---------- spending trends ----------
// Last 12 months against the 12 before, by category, compared with prices.
export function categoryTrends(L, today, inflation = 3) {
  const end = today, mid = new Date(Date.parse(today) - 365 * DAY).toISOString().slice(0, 10), start = new Date(Date.parse(today) - 730 * DAY).toISOString().slice(0, 10);
  const a = totals(L, mid, end).cats, b = totals(L, start, mid).cats;
  const rows = [];
  for (const [name, now] of a) {
    const before = b.get(name) || 0;
    if (now < 10000 && before < 10000) continue; // under £100 a year
    rows.push({ name, now, before, change: before ? (now - before) / before : null, aboveInflation: before ? (now - before) / before > inflation / 100 + 0.02 : false });
  }
  return rows.sort((x, y) => (y.change ?? 9) - (x.change ?? 9));
}

// ---------- what if ----------
// Overpaying or a lump sum off a loan
export function whatIfLoan(owed, ratePct, payment, startISO, { extra = 0, lump = 0 } = {}) {
  const base = amortise(owed, ratePct, payment, startISO);
  const alt = amortise(Math.max(0, owed - lump), ratePct, payment, startISO, extra);
  return { base, alt, savedInterest: base.never || alt.never ? null : base.totalInterest - alt.totalInterest, monthsSooner: base.never || alt.never ? null : base.months - alt.months };
}
// A big purchase: what the money might have grown to instead
export function whatIfPurchase(cost, growthPct, inflationPct, years) {
  const real = (1 + growthPct / 100) / (1 + inflationPct / 100) - 1;
  return { lostGrowth: Math.round(cost * Math.pow(1 + real, years) - cost), wouldBe: Math.round(cost * Math.pow(1 + real, years)) };
}
// Moving taxable savings into a cash ISA: tax saved each year at your savings tax rate
export function whatIfIsa(amount, ratePct, taxRatePct, allowanceLeft) {
  const moved = Math.min(amount, allowanceLeft ?? amount);
  const interest = Math.round(moved * ratePct / 100);
  return { moved, interest, taxSaved: Math.round(interest * taxRatePct / 100) };
}

// Goals: when you'll get there at the rate you've been saving
export function goalPace(L, g, today) {
  const ago = new Date(Date.parse(today) - 182 * DAY).toISOString().slice(0, 10);
  const val = (d) => (g.accounts || []).reduce((s, id) => s + (accountById(L, id) ? toBase(L, valueOf(L, id, d), currencyOf(L, id)) : 0), 0) + (g.extra || 0);
  const now = val(today), then = val(ago);
  const perMonth = Math.round((now - then) / 6);
  if (now >= g.target) return { perMonth, eta: today, onTrack: true };
  if (perMonth <= 0) return { perMonth, eta: null, onTrack: false };
  const months = Math.ceil((g.target - now) / perMonth);
  const d = new Date(Date.parse(today)); d.setUTCMonth(d.getUTCMonth() + months);
  const eta = d.toISOString().slice(0, 10);
  return { perMonth, eta, onTrack: !g.date || eta <= g.date };
}
export const netWorthOn = (L, date) => netWorthSeries(L, date).at(-1)?.value ?? 0;

// ---------- year in review (calendar year) ----------
export function yearReview(L, year, today) {
  const from = `${year}-01-01`, to = `${year}-12-31` < today ? `${year}-12-31` : today;
  const cur = totals(L, from, to), prev = totals(L, `${year - 1}-01-01`, `${year - 1}-12-31`);
  const months = [];
  for (let m = 1; m <= 12; m++) {
    const k = `${year}-${String(m).padStart(2, '0')}`;
    if (`${k}-01` > to) break;
    const t = totals(L, `${k}-01`, monthEnd(k) < to ? monthEnd(k) : to);
    months.push({ month: k, in: t.in, out: t.out, net: t.net });
  }
  const catRows = [...cur.cats].map(([name, v]) => ({ name, v, prev: prev.cats.get(name) || 0 })).sort((a, b) => b.v - a.v);
  const big = L.transactions.filter((t) => !t.to && !t.inv && t.amount < 0 && t.date >= from && t.date <= to && accountById(L, t.account)?.type !== 'pension').sort((a, b) => a.amount - b.amount).slice(0, 5);
  const nw = netWorthSeries(L, to);
  const nwEnd = nw.find((p) => p.month === to.slice(0, 7))?.value ?? nw.at(-1)?.value ?? null;
  const nwStart = nw.find((p) => p.month === `${year - 1}-12`)?.value ?? null;
  const withMoney = months.filter((m) => m.in || m.out);
  const best = withMoney.length ? withMoney.reduce((a, b) => (b.net > a.net ? b : a)) : null;
  const worst = withMoney.length ? withMoney.reduce((a, b) => (b.out > a.out ? b : a)) : null;
  const subs = subscriptions(L, to);
  return { year, from, to, partial: to < `${year}-12-31`, cur, prev, months, catRows, big, best, worst,
    netWorth: nwEnd, netWorthChange: nwEnd != null && nwStart != null ? nwEnd - nwStart : null,
    rate: cur.in > 0 ? cur.net / cur.in : null, subsYearly: subs.reduce((s, x) => s + x.yearly, 0), subsCount: subs.length };
}
