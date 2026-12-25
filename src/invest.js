// Investments, valuations, net worth, capital gains and pension allowance. Pure logic.
import {
  accountById, balanceOf, currencyOf, toBase, received, inNetWorth, monthKey, monthsBetween, taxYearOf, taxYearRange,
  isTaxFree, categoryTax, parts, accountTxns, memo,
} from './ledger.js';

export const INV_ACTIONS = {
  buy: 'Buy', sell: 'Sell', div: 'Dividend', interest: 'Interest', reinvest: 'Reinvested dividend',
  sharesIn: 'Shares transferred in', sharesOut: 'Shares transferred out', fee: 'Fee',
};
export const SEC_KINDS = { fund: 'Fund (OEIC or unit trust)', etf: 'ETF', share: 'Share', trust: 'Investment trust', bond: 'Bond or gilt', other: 'Other' };
export const VALUED_TYPES = ['pension', 'property', 'vehicle'];

const minor = (major) => Math.round(major * 100);
const byDate = (a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : (a.seq || 0) - (b.seq || 0));

// ---------- prices ----------
export function priceOn(L, sec, date) {
  let best = null;
  for (const p of L.prices) if (p.security === sec && (!date || p.date <= date) && (!best || p.date > best.date)) best = p;
  let tx = null;
  for (const t of L.transactions) {
    const i = t.inv;
    if (i && i.security === sec && i.price && (!date || t.date <= date) && (!tx || t.date > tx.date)) tx = { date: t.date, price: i.price };
  }
  if (best && (!tx || best.date >= tx.date)) return best;
  return tx || best;
}

// ---------- holdings ----------
export function invTxns(L, accountId, asOf = null) {
  return accountTxns(L, accountId).filter((t) => t.inv && t.account === accountId && (!asOf || t.date <= asOf));
}
export function hasHoldings(L, accountId) { return memo(L, 'withHoldings', () => new Set(L.transactions.filter((t) => t.inv).map((t) => t.account))).has(accountId); }

export function holdings(L, accountId, asOf = null) {
  const map = new Map();
  for (const t of invTxns(L, accountId, asOf)) {
    const i = t.inv;
    if (!i.security) continue;
    const h = map.get(i.security) || { security: i.security, units: 0, cost: 0, income: 0 };
    const u = Number(i.units) || 0;
    switch (i.action) {
      case 'buy': h.units += u; h.cost += -t.amount; break; // amount includes fees
      case 'reinvest': h.units += u; h.cost += i.income || minor(u * (i.price || 0)); h.income += i.income || 0; break;
      case 'sharesIn': h.units += u; h.cost += i.cost ?? minor(u * (i.price || 0)); break;
      case 'sell': case 'sharesOut': {
        const avg = h.units > 0 ? h.cost / h.units : 0;
        h.cost -= avg * Math.min(u, h.units); h.units -= u; break;
      }
      case 'div': case 'interest': h.income += t.amount; break;
      default: break;
    }
    if (Math.abs(h.units) < 1e-9) { h.units = 0; h.cost = 0; }
    map.set(i.security, h);
  }
  const out = [];
  for (const h of map.values()) {
    const sec = L.securities.find((s) => s.id === h.security);
    const p = priceOn(L, h.security, asOf);
    const value = p ? minor(h.units * p.price) : Math.round(h.cost);
    out.push({ ...h, cost: Math.round(h.cost), sec, price: p?.price ?? null, priceDate: p?.date ?? null, value, gain: value - Math.round(h.cost) });
  }
  return out.filter((h) => h.units > 1e-9 || h.income).sort((a, b) => b.value - a.value);
}

// ---------- account value ----------
export function latestValuation(L, id, asOf = null) {
  let best = null;
  for (const v of L.valuations) if (v.account === id && v.value != null && (!asOf || v.date <= asOf) && (!best || v.date > best.date)) best = v;
  return best;
}
function flowsAfter(L, id, after, asOf) {
  let s = 0;
  for (const t of accountTxns(L, id)) {
    if (t.date <= after) continue;
    if (asOf && t.date > asOf) break;
    if (t.account === id) s += t.amount;
    else if (t.to === id) s += received(t);
  }
  return s;
}
// What an account is worth: cash plus holdings at market value, or the latest
// valuation plus money paid in or out since it.
export function valueOf(L, id, asOf = null) {
  const v = latestValuation(L, id, asOf);
  const base = v ? v.value + flowsAfter(L, id, v.date, asOf) : balanceOf(L, id, asOf);
  if (!hasHoldings(L, id)) return base;
  return base + holdings(L, id, asOf).reduce((s, h) => s + h.value, 0);
}
export const isValued = (L, a) => L.valuations.some((v) => v.account === a.id) || (VALUED_TYPES.includes(a.type) && !hasHoldings(L, a.id));

// Monthly value and money paid in, for a valued or investment account.
export function valueSeries(L, id, today) {
  const dates = [...L.transactions.filter((t) => t.account === id || t.to === id).map((t) => t.date), ...L.valuations.filter((v) => v.account === id).map((v) => v.date)].sort();
  if (!dates.length) return [];
  const cats = new Map(L.categories.map((c) => [c.id, categoryTax(c)]));
  const vals = L.valuations.filter((v) => v.account === id && v.value != null).sort((x, y) => x.date.localeCompare(y.date));
  const firstVal = vals[0];
  const a = accountById(L, id);
  // Money paid in: from the first valuation onwards, that valuation is the starting point,
  // since earlier history usually isn't recorded.
  const paidBy = (end) => {
    let paid = firstVal && firstVal.date <= end ? firstVal.value : a.opening || 0;
    const after = firstVal && firstVal.date <= end ? firstVal.date : '';
    for (const t of L.transactions) {
      if (t.date > end || t.date <= after) continue;
      if (t.to === id) paid += received(t);
      else if (t.account === id && !t.inv) {
        const income = parts(t).some((p) => cats.get(p.category) === 'interest' || cats.get(p.category) === 'dividend');
        if (!income) paid += t.amount;
      }
    }
    return paid;
  };
  return monthsBetween(dates[0], today).map((k) => {
    const end = monthEndISO(k) > today ? today : monthEndISO(k);
    return { month: k, date: end, value: valueOf(L, id, end), paid: paidBy(end) };
  });
}
function monthEndISO(k) { const [y, m] = k.split('-').map(Number); return new Date(Date.UTC(y, m, 0)).toISOString().slice(0, 10); }

// Net worth at each month end, valuations and holdings included.
export function netWorthSeries(L, today) {
  const accts = L.accounts.filter(inNetWorth);
  const all = [...L.transactions.map((t) => t.date), ...L.valuations.map((v) => v.date)].sort();
  if (!all.length) return [];
  const months = monthsBetween(all[0], today);
  const totals = months.map(() => 0);
  for (const a of accts) {
    const cur = currencyOf(L, a.id);
    const own = accountTxns(L, a.id);
    const vals = L.valuations.filter((v) => v.account === a.id && v.value != null);
    // an account with only an opening balance (no transactions yet) still counts, from when it was opened
    const first = [own[0]?.date, ...vals.map((v) => v.date), a.opening ? (a.openedOn || all[0]) : null].filter(Boolean).sort()[0];
    if (!first) continue;
    const simple = !vals.length && !own.some((t) => t.inv);
    let i = 0, bal = a.opening || 0;
    months.forEach((k, mi) => {
      const end = monthEndISO(k) > today ? today : monthEndISO(k);
      if (end < first.slice(0, 7) + '-01') return;
      let v;
      if (simple) {
        while (i < own.length && own[i].date <= end) { const t = own[i++]; bal += t.account === a.id ? t.amount : received(t); }
        v = bal;
      } else v = valueOf(L, a.id, end);
      totals[mi] += toBase(L, v, cur);
    });
  }
  return months.map((k, mi) => ({ month: k, date: monthEndISO(k) > today ? today : monthEndISO(k), value: totals[mi] }));
}

// ---------- capital gains (HMRC share matching: same day, 30 days, then the pool) ----------
export function cgtReport(L, y) {
  const [from, to] = taxYearRange(y);
  const taxable = new Set(L.accounts.filter((a) => !isTaxFree(a)).map((a) => a.id));
  const bySec = new Map();
  for (const t of L.transactions) {
    if (!t.inv || !taxable.has(t.account) || !t.inv.security) continue;
    if (!['buy', 'sell', 'reinvest', 'sharesIn'].includes(t.inv.action)) continue;
    (bySec.get(t.inv.security) || bySec.set(t.inv.security, []).get(t.inv.security)).push(t);
  }
  const disposals = [];
  for (const [sec, list] of bySec) {
    list.sort(byDate);
    const acqs = list.filter((t) => t.inv.action !== 'sell').map((t) => ({
      date: t.date, units: Number(t.inv.units) || 0,
      cost: t.inv.action === 'buy' ? -t.amount : t.inv.action === 'reinvest' ? (t.inv.income || minor(t.inv.units * t.inv.price)) : (t.inv.cost ?? minor(t.inv.units * (t.inv.price || 0))),
    }));
    for (const a of acqs) a.left = a.units;
    const sells = list.filter((t) => t.inv.action === 'sell').map((t) => ({ date: t.date, units: Number(t.inv.units) || 0, proceeds: t.amount, matched: [], left: Number(t.inv.units) || 0 }));
    const take = (s, a, label) => {
      const u = Math.min(s.left, a.left);
      if (u <= 0) return;
      const c = (a.cost * u) / a.units;
      s.matched.push({ rule: label, units: u, cost: c });
      s.left -= u; a.left -= u;
    };
    // 1 & 2: same day, then acquisitions in the next 30 days
    for (const s of sells) {
      for (const a of acqs) if (a.date === s.date) take(s, a, 'Same day');
      const limit = new Date(Date.parse(s.date) + 30 * 86400000).toISOString().slice(0, 10);
      for (const a of acqs) if (a.date > s.date && a.date <= limit) take(s, a, '30-day rule');
    }
    // 3: the section 104 pool, in date order
    let poolUnits = 0, poolCost = 0;
    const events = [...acqs.map((a) => ({ kind: 'a', date: a.date, a })), ...sells.map((s) => ({ kind: 's', date: s.date, s }))]
      .sort((x, z) => (x.date < z.date ? -1 : x.date > z.date ? 1 : x.kind === 'a' ? -1 : 1));
    for (const e of events) {
      if (e.kind === 'a') { if (e.a.left > 0) { poolUnits += e.a.left; poolCost += (e.a.cost * e.a.left) / e.a.units; e.a.left = 0; } }
      else if (e.s.left > 0) {
        const u = Math.min(e.s.left, poolUnits);
        const c = poolUnits ? (poolCost * u) / poolUnits : 0;
        if (u > 0) { e.s.matched.push({ rule: 'Pool', units: u, cost: c }); poolUnits -= u; poolCost -= c; e.s.left -= u; }
      }
    }
    for (const s of sells) {
      if (s.date < from || s.date > to) continue;
      const cost = Math.round(s.matched.reduce((x, m) => x + m.cost, 0));
      disposals.push({ date: s.date, security: L.securities.find((x) => x.id === sec), units: s.units, proceeds: s.proceeds, cost, gain: s.proceeds - cost, rules: [...new Set(s.matched.map((m) => m.rule))], unmatched: s.left > 1e-9 });
    }
  }
  disposals.sort(byDate);
  const gains = disposals.filter((d) => d.gain > 0).reduce((s, d) => s + d.gain, 0);
  const losses = -disposals.filter((d) => d.gain < 0).reduce((s, d) => s + d.gain, 0);
  const aea = cgtExemption(y);
  const net = gains - losses;
  return { year: y, disposals, gains, losses, net, aea, taxable: Math.max(0, net - aea), proceeds: disposals.reduce((s, d) => s + d.proceeds, 0) };
}
export function cgtExemption(y) { return y >= 2024 ? 300000 : y === 2023 ? 600000 : y >= 2020 ? 1230000 : 1200000; }

// ---------- pension annual allowance ----------
export function annualAllowance(y) { return y >= 2023 ? 6000000 : y >= 2014 ? 4000000 : 5000000; }
export function pensionContributions(L, y) {
  const [from, to] = taxYearRange(y);
  const cats = new Map(L.categories.map((c) => [c.id, categoryTax(c)]));
  const rows = [];
  for (const a of L.accounts.filter((x) => x.type === 'pension')) {
    let personal = 0, other = 0;
    for (const t of L.transactions) {
      if (t.date < from || t.date > to) continue;
      if (t.to === a.id && t.account !== a.id) personal += toBase(L, received(t), currencyOf(L, a.id));
      else if (t.account === a.id && !t.to && !t.inv && t.amount > 0) {
        const income = parts(t).some((p) => ['interest', 'dividend'].includes(cats.get(p.category)));
        if (!income) other += toBase(L, t.amount, currencyOf(L, a.id));
      }
    }
    // Relief at source: you pay 80, the provider claims 20 from HMRC, and the 100 counts.
    const gross = (a.ras ? Math.round(personal * 1.25) : personal) + other;
    if (personal || other) rows.push({ account: a, personal, other, gross, ras: !!a.ras });
  }
  return { year: y, rows, total: rows.reduce((s, r) => s + r.gross, 0) };
}
// Allowance, use and carry-forward for year y and the three before it.
export function pensionAllowance(L, y, { mpaa = false } = {}) {
  const span = [];
  for (let k = y - 6; k <= y; k++) span.push({ year: k, contributions: pensionContributions(L, k).total, allowance: mpaa ? 1000000 : annualAllowance(k) });
  for (const r of span) r.unused = r.allowance; // remaining unused from each year
  for (let i = 0; i < span.length; i++) {
    const r = span[i];
    let need = r.contributions;
    const own = Math.min(need, r.unused); r.unused -= own; need -= own;
    if (!mpaa) for (let j = Math.max(0, i - 3); j < i && need > 0; j++) { const u = Math.min(need, span[j].unused); span[j].unused -= u; need -= u; }
    r.excess = need;
  }
  const cur = span[span.length - 1];
  const prev = mpaa ? [] : span.slice(-4, -1);
  return {
    year: y, mpaa, current: cur, previous: prev,
    carryForward: prev.reduce((s, r) => s + r.unused, 0),
    expiring: prev[0] ? prev[0].unused : 0, // lost after 5 April of year y
    available: cur.unused + prev.reduce((s, r) => s + r.unused, 0),
  };
}
