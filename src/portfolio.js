// Investment performance against a benchmark, asset allocation with targets, and a dividend calendar.
import { accountById, toBase, currencyOf, received, parts, categoryTax, monthKey } from './ledger.js';
import { valueOf, holdings, priceOn, hasHoldings, isValued } from './invest.js';
import { xirr } from './pension.js';

const DAY = 86400000, YEAR = 365.25 * DAY;
const minus = (iso, years) => { const d = new Date(Date.parse(iso)); d.setUTCFullYear(d.getUTCFullYear() - years); return d.toISOString().slice(0, 10); };
const addMonths = (iso, n) => { const d = new Date(Date.parse(iso)); d.setUTCMonth(d.getUTCMonth() + n); return d.toISOString().slice(0, 10); };

export const ASSET_CLASSES = { equity: 'Shares', bond: 'Bonds', property: 'Property', cash: 'Cash', other: 'Other' };
export const assetOf = (sec) => sec?.asset || ({ fund: 'equity', etf: 'equity', share: 'equity', trust: 'equity', bond: 'bond' }[sec?.kind] || 'other');

export const investAccounts = (L) => L.accounts.filter((a) => !a.closed && (['investment', 'isa'].includes(a.type) || (a.type === 'pension' && (a.pension?.kind || 'dc') === 'dc') || hasHoldings(L, a.id)));

// Money that moved into (+) or out of (−) a set of accounts from outside it, in a window
function externalFlows(L, ids, from, to, group = ids) {
  const set = new Set(ids), all = new Set(group);
  const cats = new Map(L.categories.map((c) => [c.id, categoryTax(c)]));
  const out = [];
  for (const t of L.transactions) {
    if (t.date <= from || t.date > to) continue;
    const inA = set.has(t.account), inB = t.to && set.has(t.to);
    if (t.to) {
      if (all.has(t.account) && all.has(t.to)) continue; // between accounts in the group
      if (inA && !inB) out.push({ date: t.date, amount: toBase(L, t.amount, currencyOf(L, t.account)) });
      else if (inB && !inA) out.push({ date: t.date, amount: toBase(L, received(t), currencyOf(L, t.to)) });
      continue;
    }
    if (!inA || t.inv) continue;
    const income = parts(t).some((p) => ['interest', 'dividend'].includes(cats.get(p.category)));
    if (!income) out.push({ date: t.date, amount: toBase(L, t.amount, currencyOf(L, t.account)) });
  }
  return out;
}

// Return over a window: money-weighted yearly rate (XIRR) and the simple percentage gain on money at work
export function performance(L, ids, today, years) {
  const from = minus(today, years);
  let start = 0, end = 0;
  const flows = [];
  for (const id of ids) {
    const cur = currencyOf(L, id);
    const dates = [...L.transactions.filter((t) => t.account === id || t.to === id).map((t) => t.date), ...L.valuations.filter((v) => v.account === id && v.value != null).map((v) => v.date)].sort();
    if (!dates.length) { const v = toBase(L, valueOf(L, id, today), cur); end += v; start += v; continue; }
    end += toBase(L, valueOf(L, id, today), cur);
    const first = dates[0];
    if (first <= from) {
      start += toBase(L, valueOf(L, id, from), cur);
      flows.push(...externalFlows(L, [id], from, today, ids));
    } else {
      // started inside the window: its first value counts as money put in
      flows.push({ date: first, amount: toBase(L, valueOf(L, id, first), cur) });
      flows.push(...externalFlows(L, [id], first, today, ids));
    }
  }
  flows.sort((a, b) => a.date.localeCompare(b.date));
  const paid = flows.reduce((s, f) => s + f.amount, 0);
  const gain = end - start - paid;
  const span = Date.parse(today) - Date.parse(from);
  const weighted = flows.reduce((s, f) => s + f.amount * (Date.parse(today) - Date.parse(f.date)) / span, 0);
  const base = start + weighted;
  if (base <= 0) return { years, from, start, end, paid, gain, pct: null, pa: null };
  const pa = xirr([{ date: from, amount: -start }, ...flows.map((f) => ({ date: f.date, amount: -f.amount })), { date: today, amount: end }].filter((f, i) => i || f.amount));
  const firstMoney = start > 0 ? from : flows[0]?.date;
  const covered = firstMoney ? (Date.parse(today) - Date.parse(firstMoney)) / span : 0;
  return { years, from, start, end, paid, gain, pct: gain / base, pa: covered > 0.8 ? pa : null, partial: covered <= 0.8 };
}
export function benchmarkReturn(L, secId, today, years) {
  const from = minus(today, years);
  const a = priceOn(L, secId, from), b = priceOn(L, secId, today);
  if (!a || !b || a.date > addMonths(from, 1)) return null; // no price near the start
  const t = (Date.parse(b.date) - Date.parse(a.date)) / YEAR;
  const pct = b.price / a.price - 1;
  return { pct, pa: t > 0.5 ? Math.pow(1 + pct, 1 / t) - 1 : null, from: a.date, to: b.date };
}

// ---------- allocation ----------
export function allocation(L, today, ids = investAccounts(L).map((a) => a.id), potAsset = null) {
  const by = Object.fromEntries(Object.keys(ASSET_CLASSES).map((k) => [k, 0]));
  let unsplit = 0;
  for (const id of ids) {
    const a = accountById(L, id); const cur = currencyOf(L, id);
    if (hasHoldings(L, id)) {
      const hs = holdings(L, id, today);
      const inHold = hs.reduce((s, h) => s + h.value, 0);
      for (const h of hs) by[assetOf(h.sec)] += toBase(L, h.value, cur);
      by.cash += toBase(L, valueOf(L, id, today) - inHold, cur);
    } else {
      const v = toBase(L, valueOf(L, id, today), cur);
      const k = a.asset || (isValued(L, a) ? potAsset : 'cash');
      if (k) by[k] += v; else unsplit += v;
    }
  }
  const total = Object.values(by).reduce((s, v) => s + v, 0);
  return { by, total, unsplit };
}
export function drift(alloc, targets) {
  const t = targets || {};
  const sumT = Object.values(t).reduce((s, v) => s + (+v || 0), 0);
  return Object.keys(ASSET_CLASSES).map((k) => {
    const actual = alloc.total ? alloc.by[k] / alloc.total : 0;
    const target = sumT ? (+t[k] || 0) / sumT : null;
    const move = target == null ? 0 : Math.round(target * alloc.total - alloc.by[k]);
    return { k, name: ASSET_CLASSES[k], value: alloc.by[k], actual, target, drift: target == null ? null : actual - target, move };
  }).filter((r) => r.value || r.target);
}

// ---------- dividend calendar ----------
// Each payer's dividends over the last 15 months, repeated a year on. Amounts scaled by units held now.
export function dividendCalendar(L, today) {
  const since = minus(today, 1.25);
  const cats = new Map(L.categories.map((c) => [c.id, categoryTax(c)]));
  const past = [];
  for (const t of L.transactions) {
    if (t.date < since || t.date > today) continue;
    const isDiv = t.inv ? ['div', 'reinvest'].includes(t.inv.action) : parts(t).some((p) => cats.get(p.category) === 'dividend');
    if (!isDiv) continue;
    const amount = t.inv?.action === 'reinvest' ? (t.inv.income || 0) : t.amount;
    if (amount <= 0) continue;
    past.push({ t, sec: t.inv?.security || null, key: `${t.account}|${t.inv?.security || t.payee || ''}`, amount: toBase(L, amount, currencyOf(L, t.account)) });
  }
  const groups = new Map();
  for (const p of past) (groups.get(p.key) || groups.set(p.key, []).get(p.key)).push(p);
  const upcoming = [];
  for (const list of groups.values()) {
    list.sort((a, b) => a.t.date.localeCompare(b.t.date));
    // keep only the last 12 months' payments as the pattern (older ones are the same months repeated)
    const yearAgo = minus(today, 1);
    const pattern = list.filter((p) => p.t.date > yearAgo).length ? list.filter((p) => p.t.date > yearAgo) : list.slice(-1);
    for (const p of pattern) {
      let next = addMonths(p.t.date, 12);
      if (next <= today) continue;
      let amount = p.amount;
      if (p.sec) {
        const then = holdings(L, p.t.account, p.t.date).find((h) => h.security === p.sec)?.units || 0;
        const now = holdings(L, p.t.account, today).find((h) => h.security === p.sec)?.units || 0;
        if (!now) continue; // sold
        if (then > 0) amount = Math.round(amount * now / then);
      }
      const name = p.sec ? (L.securities.find((s) => s.id === p.sec)?.name || p.t.payee) : (!p.t.payee || /^dividends?$/i.test(p.t.payee) ? (accountById(L, p.t.account)?.name || 'Dividend') : p.t.payee);
      upcoming.push({ date: next, month: monthKey(next), name, account: p.t.account, amount, from: p.t.date });
    }
  }
  upcoming.sort((a, b) => a.date.localeCompare(b.date));
  const months = [];
  for (let i = 0; i < 12; i++) { const k = monthKey(addMonths(today.slice(0, 8) + '01', i)); months.push({ month: k, items: upcoming.filter((u) => u.month === k), total: upcoming.filter((u) => u.month === k).reduce((s, u) => s + u.amount, 0) }); }
  const lastYear = past.filter((p) => p.t.date > minus(today, 1)).reduce((s, p) => s + p.amount, 0);
  return { months, upcoming, total: upcoming.reduce((s, u) => s + u.amount, 0), lastYear };
}
