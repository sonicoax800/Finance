// Upcoming payments, forecasts, budgets, goals and retirement. Pure logic, amounts in pence.
import {
  accountById, balanceOf, currencyOf, toBase, received, addFrequency, scheduleTxn, categoryName, parts, monthsBetween,
  monthKey, inNetWorth,
} from './ledger.js';
import { valueOf } from './invest.js';

const LIQUID = ['current', 'savings', 'cash', 'credit'];
export const isLiquid = (a) => LIQUID.includes(a.type) && !a.closed;

// Every scheduled occurrence between from and to (inclusive), without changing anything.
export function expandSchedules(L, from, to) {
  const out = [];
  for (const s of L.schedules) {
    if (!s.next || s.done) continue;
    let d = s.next, guard = 0, left = s.remaining ?? Infinity;
    while (d && d <= to && guard++ < 600 && left-- > 0) {
      if (!s.end || d <= s.end) { if (d >= from) out.push({ date: d, schedule: s, txn: scheduleTxn(s, d, L) }); }
      else break;
      d = addFrequency(d, s.freq, s.anchor);
    }
  }
  return out.sort((a, b) => a.date.localeCompare(b.date));
}

// ---------- future events, without double counting ----------
const inPlan = (a) => !!a && !a.closed;
const npay = (p) => String(p || '').toLowerCase().replace(/\b(ltd|limited|plc|dd|so|direct debit|standing order)\b/g, '').replace(/[^a-z0-9]/g, '');
const near = (a, b, days) => Math.abs(Date.parse(a) - Date.parse(b)) <= days * 86400000;

// Scheduled occurrences plus transactions already entered with future dates, from `from`
// (exclusive) to `to`. A scheduled occurrence that has already been entered (same account,
// amount and payee within 4 days) is shown once, as the entered transaction. Anything that
// still looks the same as another item (same payee and amount within 3 days) is flagged
// with `dupOf`, so it can be checked rather than silently hidden.
export function futureEvents(L, from, to) {
  const keep = (t) => inPlan(accountById(L, t.account)) || (t.to && inPlan(accountById(L, t.to)));
  const entered = L.transactions.filter((t) => t.date > from && t.date <= to && keep(t)).map((t) => ({ date: t.date, txn: t, entered: true }));
  const occ = [];
  for (const e of expandSchedules(L, from, to)) {
    if (e.date <= from || !keep(e.txn)) continue;
    const t = e.txn;
    const done = entered.find((x) => !x.schedule && x.txn.account === t.account && (x.txn.to || null) === (t.to || null)
      && near(x.date, e.date, 4) && (t.calc || x.txn.amount === t.amount) && (npay(x.txn.payee) === npay(t.payee) || x.date === e.date));
    if (done) done.schedule = e.schedule; else occ.push(e);
  }
  const all = [...occ, ...entered].sort((a, b) => a.date.localeCompare(b.date));
  for (let i = 0; i < all.length; i++) {
    const a = all[i];
    if (a.txn.to || !a.txn.amount) continue;
    for (let j = i + 1; j < all.length && near(all[j].date, a.date, 3); j++) {
      const b = all[j];
      if (b.txn.to || b.dupOf || (a.schedule && a.schedule === b.schedule)) continue;
      if (Math.abs(b.txn.amount) === Math.abs(a.txn.amount) && npay(a.txn.payee) && npay(a.txn.payee) === npay(b.txn.payee)) { b.dupOf = a; a.hasDup = true; }
    }
  }
  return all;
}

// Effect of a transaction on one account
function effect(t, id) { return t.account === id ? t.amount : t.to === id ? received(t) : 0; }

// Day-by-day projected balances for each liquid account, from today to `to`.
export function upcoming(L, today, days) {
  const to = new Date(Date.parse(today) + days * 86400000).toISOString().slice(0, 10);
  // Occurrences due today or overdue are listed under "Due now", so start after today
  const events = futureEvents(L, today, to);
  const bal = new Map(L.accounts.map((a) => [a.id, balanceOf(L, a.id, today)]));
  // Payments due now or overdue but not yet entered (listed under "Due now") still count
  for (const e of expandSchedules(L, '0000-01-01', today)) {
    for (const id of [e.txn.account, e.txn.to]) if (id && inPlan(accountById(L, id))) bal.set(id, (bal.get(id) || 0) + effect(e.txn, id));
  }
  const low = new Map();
  const rows = events.map((e) => {
    const touched = [e.txn.account, e.txn.to].filter((id) => id && inPlan(accountById(L, id)));
    const after = {};
    for (const id of touched) {
      bal.set(id, (bal.get(id) || 0) + effect(e.txn, id));
      after[id] = bal.get(id);
      const a = accountById(L, id);
      if (a && isLiquid(a) && a.type !== 'credit' && bal.get(id) < 0 && !low.has(id)) low.set(id, { account: a, date: e.date, balance: bal.get(id) });
    }
    return { ...e, after };
  });
  return { to, rows, overdrawn: [...low.values()], dups: rows.filter((r) => r.dupOf) };
}

// Weekly forecast of liquid accounts' total (in pounds) over `months`.
export function forecast(L, today, months = 6) {
  const end = new Date(Date.parse(today)); end.setUTCMonth(end.getUTCMonth() + months);
  const to = end.toISOString().slice(0, 10);
  const liquid = L.accounts.filter((a) => isLiquid(a) && inPlan(a));
  const ids = new Set(liquid.map((a) => a.id));
  let total = liquid.reduce((s, a) => s + toBase(L, balanceOf(L, a.id, today), currencyOf(L, a.id)), 0);
  const events = futureEvents(L, today, to).map((e) => e.txn);
  const points = [{ date: today, value: total }];
  let i = 0, lowest = { date: today, value: total };
  for (let d = Date.parse(today) + 7 * 86400000; d <= Date.parse(to) + 6 * 86400000; d += 7 * 86400000) {
    const iso = new Date(Math.min(d, Date.parse(to))).toISOString().slice(0, 10);
    while (i < events.length && events[i].date <= iso) {
      const t = events[i++];
      for (const id of [t.account, t.to]) if (id && ids.has(id)) total += toBase(L, effect(t, id), currencyOf(L, id));
      if (total < lowest.value) lowest = { date: t.date, value: total };
    }
    points.push({ date: iso, value: total });
    if (iso === to) break;
  }
  return { points, lowest, end: total, start: points[0].value };
}

// ---------- budgets ----------
// budget: { id, target: category id or "group:Name", amount (monthly, pence) }
export function budgetLabel(L, b) { return b.target.startsWith('group:') ? b.target.slice(6) : categoryName(L, b.target) || 'Unknown'; }
function matchesBudget(L, b, catId) {
  if (!catId) return false;
  if (b.target.startsWith('group:')) return (categoryName(L, catId) || '').split(':')[0].trim() === b.target.slice(6);
  return catId === b.target;
}
export function budgetStatus(L, from, to, monthsCount = 1) {
  const spent = new Map(L.budgets.map((b) => [b.id, 0]));
  for (const t of L.transactions) {
    if (t.to || t.date < from || t.date > to) continue;
    for (const p of parts(t)) {
      const b = L.budgets.find((x) => matchesBudget(L, x, p.category));
      if (b) spent.set(b.id, spent.get(b.id) - toBase(L, p.amount, currencyOf(L, t.account)));
    }
  }
  return L.budgets.map((b) => {
    const budget = b.amount * monthsCount, s = spent.get(b.id);
    return { budget: b, label: budgetLabel(L, b), limit: budget, spent: s, left: budget - s, pct: budget ? s / budget : 0 };
  }).sort((x, y) => y.pct - x.pct);
}
// Suggested monthly budgets from the last 12 months' average spending per group.
export function suggestBudgets(L, today) {
  const from = new Date(Date.parse(today) - 365 * 86400000).toISOString().slice(0, 10);
  const sums = new Map();
  for (const t of L.transactions) {
    if (t.to || t.date < from || t.date > today) continue;
    for (const p of parts(t)) {
      if (p.amount >= 0 || !p.category) continue;
      const g = (categoryName(L, p.category) || '').split(':')[0].trim();
      sums.set(g, (sums.get(g) || 0) - toBase(L, p.amount, currencyOf(L, t.account)));
    }
  }
  return [...sums.entries()].map(([g, v]) => ({ target: 'group:' + g, amount: Math.ceil(v / 12 / 500) * 500 })).filter((x) => x.amount > 0).sort((a, b) => b.amount - a.amount);
}

// ---------- cost plan ----------
// What you spend in a year, line by line, from the last 12 months, carried forward with a yearly
// increase to age 90. Credit cards and BBVA accounts count as one line each: what's paid into them,
// so their own transactions aren't counted twice.
export const oneLine = (a) => a.type === 'credit' || /\bbbva\b/i.test(`${a.name} ${a.institution || ''}`);
const ACCT_WORDS_SKIP = new Set(['card', 'credit', 'account', 'the', 'bank', 'plc', 'ltd', 'limited', 'services', 'europe', 'cashback', 'platinum', 'gold', 'rewards', 'current', 'savings']);
const payeeKey = (p) => (p || '').toLowerCase().replace(/\d+/g, ' ').replace(/[^a-z&]+/g, ' ').trim().replace(/\s+/g, ' ');
export const costDefaultRate = (line) => (line.kind === 'account' && line.type === 'credit') || /wiltshire\s+council/i.test(line.name) ? 5 : 3;
export function costLines(L, today, cfg = {}) {
  const [y, m] = today.split('-').map(Number);
  const from = new Date(Date.UTC(y, m - 12, 1)).toISOString().slice(0, 10); // 12 calendar months, this one included
  const ones = L.accounts.filter(oneLine);
  const oneIds = new Set(ones.map((a) => a.id));
  const cash = new Set(L.accounts.filter((a) => ['current', 'savings', 'cash'].includes(a.type) && !oneIds.has(a.id)).map((a) => a.id));
  const wordsOf = ones.map((a) => {
    const w = `${a.name} ${a.institution || ''}`.toLowerCase().split(/[^a-z]+/).filter((x) => x.length > 2 && !ACCT_WORDS_SKIP.has(x));
    if (w.some((x) => ['amex', 'american', 'express'].includes(x))) w.push('amex', 'american');
    return [a, new Set(w)];
  });
  const accountFor = (payee) => { const ws = (payee || '').toLowerCase().split(/[^a-z]+/); return wordsOf.find(([, set]) => ws.some((x) => x.length > 2 && set.has(x)))?.[0]; };
  const lines = new Map();
  const add = (key, init, amount, month) => {
    const x = lines.get(key) || lines.set(key, { key, total: 0, months: new Set(), names: new Map(), ...init }).get(key);
    x.total += amount;
    if (amount > 0) x.months.add(month);
    if (init.name0) x.names.set(init.name0, (x.names.get(init.name0) || 0) + 1);
  };
  for (const t of L.transactions) {
    if (t.date < from || t.date > today || !cash.has(t.account)) continue;
    const month = t.date.slice(0, 7), base = -toBase(L, t.amount, currencyOf(L, t.account));
    if (t.to) {
      const a = oneIds.has(t.to) && accountById(L, t.to);
      if (a) add('a:' + a.id, { kind: 'account', name: a.name, type: a.type, account: a.id }, base, month);
      continue; // other transfers between your own accounts aren't costs
    }
    const a = accountFor(t.payee);
    if (a) { add('a:' + a.id, { kind: 'account', name: a.name, type: a.type, account: a.id }, base, month); continue; }
    // money in from a payee nets off what you paid them (a refund); payees that only pay you drop out below
    add('p:' + (payeeKey(t.payee) || '-'), { kind: 'payee', name0: (t.payee || 'No payee').trim() }, base, month);
  }
  const out = [];
  for (const x of lines.values()) {
    if (x.total <= 0 || !x.months.size) continue;
    const ms = [...x.months].sort();
    const span = monthsBetween(ms[0] + '-01', ms[ms.length - 1] + '-01').length;
    // monthly: paid in at least 3 months, and in most months from the first to the last
    const monthly = ms.length >= 3 && ms.length >= span * 0.75;
    const name = x.name || [...x.names.entries()].sort((a, b) => b[1] - a[1])[0][0];
    const annual = monthly ? Math.round((x.total / ms.length) * 12) : x.total;
    const line = { key: x.key, name, kind: x.kind, type: x.type, account: x.account, monthly, months: ms.length, total: x.total, perMonth: monthly ? Math.round(x.total / ms.length) : null, annual };
    const o = cfg.lines?.[x.key] || {};
    line.rate = o.rate ?? costDefaultRate(line);
    // your own figure for a year, kept until you reset it
    line.calc = annual;
    if (o.amount != null) { line.annual = o.amount; line.edited = true; }
    line.off = !!o.off;
    out.push(line);
  }
  return out.sort((a, b) => b.annual - a.annual);
}
// Year by year from today to age 90: each line grows by its own rate
export function costProjection(lines, dob, today, endAge = 90) {
  const age0 = Math.floor((Date.parse(today) - Date.parse(dob)) / (365.2425 * 86400000));
  const on = lines.filter((x) => !x.off), rows = [];
  for (let k = 0; age0 + k <= endAge; k++) {
    const annual = Math.round(on.reduce((t, x) => t + x.annual * (1 + x.rate / 100) ** k, 0));
    rows.push({ year: +today.slice(0, 4) + k, age: age0 + k, annual, monthly: Math.round(annual / 12) });
  }
  return rows;
}

// ---------- goals ----------
// goal: { id, name, target (pence), date, accounts: [ids], start (pence, optional) }
export function goalStatus(L, g, today) {
  const saved = (g.accounts || []).reduce((s, id) => s + (accountById(L, id) ? toBase(L, valueOf(L, id, today), currencyOf(L, id)) : 0), 0) + (g.extra || 0);
  const left = Math.max(0, g.target - saved);
  let monthsLeft = null, perMonth = null;
  if (g.date && g.date > today) {
    monthsLeft = Math.max(1, monthsBetween(today, g.date).length - 1);
    perMonth = Math.ceil(left / monthsLeft);
  }
  return { goal: g, saved, left, pct: g.target ? Math.min(1, saved / g.target) : 0, monthsLeft, perMonth, done: saved >= g.target };
}

// ---------- retirement ----------
// cfg: { birthYear, retireAge, spa, statePension (annual pence), accounts: [ids], monthly (pence), growth (% real),
//        drawdown: 'rate' | 'deplete', rate (%), endAge, lumpSum (bool) }
export const LSA = 26827500; // lump sum allowance
export const FULL_STATE_PENSION = 1254760; // 2026/27, £241.30 a week
export function retirementDefaults(L) {
  const pensions = L.accounts.filter((a) => !a.closed && ['pension', 'isa', 'investment'].includes(a.type)).map((a) => a.id);
  return { birthYear: 1965, retireAge: 65, spa: 67, statePension: FULL_STATE_PENSION, accounts: pensions, monthly: 0, growth: 4, drawdown: 'deplete', rate: 4, endAge: 95, lumpSum: true };
}
export function retirementPlan(L, cfg, today) {
  const year = +today.slice(0, 4);
  const age = year - cfg.birthYear;
  const pot0 = cfg.accounts.reduce((s, id) => s + (accountById(L, id) ? toBase(L, valueOf(L, id, today), currencyOf(L, id)) : 0), 0);
  const g = (cfg.growth || 0) / 100;
  const series = [];
  let pot = pot0;
  for (let a = age; a < cfg.retireAge; a++) {
    series.push({ age: a, pot, phase: 'saving' });
    pot = pot * (1 + g) + (cfg.monthly || 0) * 12;
  }
  const atRetire = pot;
  const lump = cfg.lumpSum ? Math.min(Math.round(atRetire * 0.25), LSA) : 0;
  pot -= lump;
  const n = Math.max(1, (cfg.endAge || 95) - cfg.retireAge + 1); // withdrawals at the start of each year, endAge included
  // Level income that runs the pot down to nothing by endAge (or a fixed % of the starting pot)
  const income = cfg.drawdown === 'rate' ? Math.round(pot * (cfg.rate || 4) / 100)
    : g > 0 ? Math.floor((pot * g) / ((1 - Math.pow(1 + g, -n)) * (1 + g))) : Math.floor(pot / n);
  let runOut = null;
  for (let a = cfg.retireAge; a <= (cfg.endAge || 95); a++) {
    series.push({ age: a, pot: Math.max(0, pot), phase: 'drawing' });
    pot = (pot - income) * (1 + g);
    if (pot < -100 && runOut === null) runOut = a;
  }
  const sp = cfg.statePension || 0;
  return {
    age, potNow: pot0, atRetire: Math.round(atRetire), lump, income, statePension: sp,
    totalFrom: (cfg.spa <= cfg.retireAge) ? income + sp : income, totalAfterSpa: income + sp, runOut, series,
  };
}

// ---------- loans and mortgages ----------
// Monthly repayment that clears `principal` (pence) over `months` at `ratePct` a year.
export function loanPayment(principal, ratePct, months) {
  const r = ratePct / 1200;
  if (!months) return 0;
  return r ? Math.ceil((principal * r) / (1 - Math.pow(1 + r, -months))) : Math.ceil(principal / months);
}
// Month-by-month schedule from today's balance owed (positive pence).
export function amortise(owed, ratePct, payment, startISO, extra = 0) {
  const r = ratePct / 1200;
  const rows = [];
  let bal = owed, totalInterest = 0, d = startISO;
  for (let i = 0; i < 600 && bal > 0; i++) {
    const interest = Math.round(bal * r);
    let pay = payment + extra;
    if (pay <= interest) return { rows, never: true, totalInterest: null, payoff: null, months: null };
    if (pay > bal + interest) pay = bal + interest;
    bal = bal + interest - pay;
    totalInterest += interest;
    rows.push({ date: d, payment: pay, interest, principal: pay - interest, balance: bal });
    const [y, m, dd] = d.split('-').map(Number);
    const nd = new Date(Date.UTC(y, m, Math.min(dd, new Date(Date.UTC(y, m + 1, 0)).getUTCDate())));
    d = nd.toISOString().slice(0, 10);
  }
  return { rows, totalInterest, payoff: rows.length ? rows[rows.length - 1].date : startISO, months: rows.length, never: false };
}
