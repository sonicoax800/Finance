// Pure ledger logic: no DOM, no network. Amounts are integer pence.

export const ACCOUNT_TYPES = {
  current: 'Current account',
  savings: 'Savings',
  isa: 'ISA',
  credit: 'Credit card',
  loan: 'Loan / mortgage',
  investment: 'Investment',
  pension: 'Pension',
  property: 'Property',
  vehicle: 'Vehicle',
  cash: 'Cash',
  other: 'Other',
};

export const FREQUENCIES = {
  weekly: 'Weekly',
  fortnightly: 'Every 2 weeks',
  fourweekly: 'Every 4 weeks',
  monthly: 'Monthly',
  quarterly: 'Quarterly',
  sixmonthly: 'Every 6 months',
  yearly: 'Yearly',
};

export function emptyLedger() {
  return {
    schema: 1,
    seq: 0,
    accounts: [],
    categories: [],
    payees: [],
    transactions: [],
    schedules: [],
    valuations: [],
    securities: [],
    prices: [],
    budgets: [],
    goals: [],
    rules: [],
    reports: [],
    learn: {},      // category corrections per payee, for rule suggestions
    dismissed: [],  // check-up items the user said are fine
    audit: [],      // who changed what, when (last 1,000 saves)
    history: [],    // before and after of each change to a transaction, account, valuation or share
  };
}

// Older ledgers don't have the newer lists; add them so every screen can rely on them.
export function normalize(L) {
  const base = emptyLedger();
  for (const k of Object.keys(base)) if (L[k] === undefined) L[k] = base[k];
  return L;
}

// The category parts of a transaction: its splits, or itself. Share trades have none
// (buying a fund isn't spending); a reinvested dividend counts as income.
export function parts(t) {
  if (t.to) return [];
  if (t.inv) {
    const a = t.inv.action;
    if (a === 'buy' || a === 'sell' || a === 'sharesIn' || a === 'sharesOut') return [];
    if (a === 'reinvest') return [{ category: t.category, amount: t.inv.income || 0 }];
  }
  if (t.splits && t.splits.length) return t.splits;
  return [{ category: t.category, amount: t.amount }];
}

// Payee names compared loosely: case, punctuation and trailing reference numbers ignored
export const payeeKey = (s) => String(s || '').toLowerCase().replace(/\b(ltd|limited|plc|uk|dd|so|direct debit|standing order|card payment)\b/g, ' ')
  .replace(/\d{3,}/g, ' ').replace(/[^a-z0-9&]+/g, ' ').trim();
// Each time the user changes a payee's category to the same one, the count goes up
function learnCategory(L, payee, category) {
  const k = payeeKey(payee); if (!k) return;
  L.learn ||= {};
  const cur = L.learn[k];
  L.learn[k] = cur && cur.category === category ? { ...cur, n: cur.n + 1, name: payee } : { category, n: 1, name: payee };
}

export function uid(prefix = '') {
  const a = new Uint8Array(8);
  globalThis.crypto.getRandomValues(a);
  return prefix + Array.from(a, (b) => b.toString(16).padStart(2, '0')).join('');
}

// ---------- money ----------
export function parseMoney(v) {
  if (v === null || v === undefined || v === '') return null;
  if (typeof v === 'number') return Math.round(v * 100);
  let s = String(v).trim();
  if (!s) return null;
  let neg = false;
  if (/^\(.*\)$/.test(s)) { neg = true; s = s.slice(1, -1); }
  if (/\b(DR|dr)\b/.test(s)) neg = true;
  s = s.replace(/\b(CR|DR|cr|dr)\b/g, '');
  if (s.includes('-')) neg = !neg;
  s = s.replace(/[£$€,\s-]/g, '');
  if (!/^\d*\.?\d*$/.test(s) || s === '' || s === '.') return null;
  const n = Math.round(parseFloat(s) * 100);
  return neg ? -n : n;
}

const fmts = new Map();
// Dates in lists: "25 Dec" this year, "25 Dec ’25" or "2 Jan ’27" for other years, so they fit the date column
export const fmtDateShort = (iso, today = new Date().toISOString().slice(0, 10)) => (!iso ? '' : iso.slice(0, 4) === today.slice(0, 4) ? fmtDate(iso).replace(/ \d{4}$/, '') : fmtDate(iso).replace(/ 20(\d\d)$/, ' ’$1'));
// Whole pounds, for summaries, forecasts, plans and reviews (pence are kept wherever money actually moves)
export const fmtWhole = (p, cur) => fmt(Math.round((p || 0) / 100) * 100, cur).replace(/\.00$/, '');
export function fmt(p, cur = 'GBP') {
  let f = fmts.get(cur);
  if (!f) { f = new Intl.NumberFormat('en-GB', { style: 'currency', currency: cur }); fmts.set(cur, f); }
  return f.format((p || 0) / 100);
}

// ---------- currencies ----------
// Amounts are stored in minor units (pence, cents) of the account's own currency.
// Totals across accounts are converted to pounds using rates set in Settings.
export const CURRENCIES = {
  GBP: 'Pound sterling', EUR: 'Euro', USD: 'US dollar', CHF: 'Swiss franc', CAD: 'Canadian dollar', AUD: 'Australian dollar',
  NZD: 'New Zealand dollar', SEK: 'Swedish krona', NOK: 'Norwegian krone', DKK: 'Danish krone', PLN: 'Polish złoty',
  HKD: 'Hong Kong dollar', SGD: 'Singapore dollar', ZAR: 'South African rand',
};
export const BASE = 'GBP';
export const currencyOf = (L, id) => accountById(L, id)?.currency || BASE;
export function rateOf(L, cur) { return cur === BASE ? 1 : Number(L.settings?.rates?.[cur]) || null; }
export function toBase(L, minor, cur) { const r = rateOf(L, cur); return Math.round((minor || 0) * (r ?? 1)); }
export function missingRates(L) {
  const used = new Set(L.accounts.map((a) => a.currency || BASE));
  return [...used].filter((c) => c !== BASE && !rateOf(L, c));
}
// What a transfer adds to the receiving account, in that account's currency.
export const received = (t) => (t.toAmount !== undefined && t.toAmount !== null ? t.toAmount : -t.amount);
export const inNetWorth = (a) => !a.excludeNW;
export function toPounds(p) { return Math.round(p) / 100; }

// ---------- dates (ISO yyyy-mm-dd strings) ----------
export function todayISO(d = new Date()) {
  const z = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${z(d.getMonth() + 1)}-${z(d.getDate())}`;
}

export function parseDate(v) {
  if (v === null || v === undefined || v === '') return null;
  if (v instanceof Date && !isNaN(v)) {
    // ExcelJS gives dates as UTC midnight
    const z = (n) => String(n).padStart(2, '0');
    return `${v.getUTCFullYear()}-${z(v.getUTCMonth() + 1)}-${z(v.getUTCDate())}`;
  }
  if (typeof v === 'number' && v > 20000 && v < 80000) {
    // Excel serial date
    const d = new Date(Date.UTC(1899, 11, 30) + v * 86400000);
    return parseDate(d);
  }
  const s = String(v).trim();
  let m = s.match(/^(\d{4})-(\d{1,2})-(\d{1,2})/);
  if (m) return iso(+m[1], +m[2], +m[3]);
  m = s.match(/^(\d{1,2})[\/.\-](\d{1,2})[\/.\-](\d{2,4})$/); // UK day-first
  if (m) {
    let y = +m[3];
    if (y < 100) y += y < 70 ? 2000 : 1900;
    return iso(y, +m[2], +m[1]);
  }
  m = s.match(/^(\d{1,2})[\s\-]([A-Za-z]{3,})[\s\-,]*(\d{2,4})$/);
  if (m) {
    const mon = MONTHS.indexOf(m[2].slice(0, 3).toLowerCase());
    if (mon >= 0) {
      let y = +m[3];
      if (y < 100) y += 2000;
      return iso(y, mon + 1, +m[1]);
    }
  }
  return null;
}
const MONTHS = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];
function iso(y, mo, d) {
  if (mo < 1 || mo > 12 || d < 1 || d > 31) return null;
  const dt = new Date(Date.UTC(y, mo - 1, d));
  if (dt.getUTCMonth() !== mo - 1) return null;
  return dt.toISOString().slice(0, 10);
}

function daysInMonth(y, m0) { return new Date(Date.UTC(y, m0 + 1, 0)).getUTCDate(); }

export function addFrequency(dateISO, freq, anchorDay) {
  const [y, m, d] = dateISO.split('-').map(Number);
  const base = new Date(Date.UTC(y, m - 1, d));
  const addDays = (n) => new Date(base.getTime() + n * 86400000).toISOString().slice(0, 10);
  const addMonths = (n) => {
    const t = (m - 1) + n;
    const ny = y + Math.floor(t / 12);
    const nm = ((t % 12) + 12) % 12;
    const day = Math.min(anchorDay || d, daysInMonth(ny, nm));
    return new Date(Date.UTC(ny, nm, day)).toISOString().slice(0, 10);
  };
  switch (freq) {
    case 'weekly': return addDays(7);
    case 'fortnightly': return addDays(14);
    case 'fourweekly': return addDays(28);
    case 'monthly': return addMonths(1);
    case 'quarterly': return addMonths(3);
    case 'sixmonthly': return addMonths(6);
    case 'yearly': return addMonths(12);
    default: throw new Error('Unknown frequency ' + freq);
  }
}

export function fmtDate(isoStr) {
  if (!isoStr) return '';
  const [y, m, d] = isoStr.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d)).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' });
}

// ---------- lookups ----------
export const accountById = (L, id) => L.accounts.find((a) => a.id === id);
export const categoryById = (L, id) => L.categories.find((c) => c.id === id);
export const categoryName = (L, id) => categoryById(L, id)?.name || '';

export function findOrCreateCategory(L, name) {
  const n = (name || '').trim();
  if (!n) return null;
  let c = L.categories.find((x) => x.name.toLowerCase() === n.toLowerCase());
  if (!c) { c = { id: uid('c'), name: n }; L.categories.push(c); L.categories.sort((a, b) => a.name.localeCompare(b.name)); }
  return c.id;
}

// ---------- operations (replayable, so edits from two devices can be merged) ----------
// Each op is a plain object; applyOp mutates the ledger. Ops carry full records so
// replaying onto a newer copy of the ledger is last-write-wins per record.

// ---------- caches ----------
// Lookups that would otherwise scan every transaction are worked out once per change to the
// ledger. Every change goes through applyOp, which moves the ledger's revision on.
const REV = new WeakMap(), CACHE = new WeakMap();
export const touch = (L) => REV.set(L, (REV.get(L) || 0) + 1);
export function memo(L, key, fn) {
  const rev = REV.get(L) || 0;
  let c = CACHE.get(L);
  if (!c || c.rev !== rev || c.n !== L.transactions.length) { c = { rev, n: L.transactions.length, v: new Map() }; CACHE.set(L, c); }
  if (!c.v.has(key)) c.v.set(key, fn());
  return c.v.get(key);
}
// Transactions touching each account (either side), oldest first
export function accountTxns(L, id) {
  return memo(L, 'byAccount', () => {
    const m = new Map();
    for (const t of L.transactions) {
      (m.get(t.account) || m.set(t.account, []).get(t.account)).push(t);
      if (t.to && t.to !== t.account) (m.get(t.to) || m.set(t.to, []).get(t.to)).push(t);
    }
    for (const list of m.values()) list.sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : (a.seq || 0) - (b.seq || 0)));
    return m;
  }).get(id) || [];
}

export function applyOp(L, op) {
  touch(L);
  normalize(L);
  switch (op.type) {
    case 'replaceAll': { for (const k of Object.keys(L)) delete L[k]; Object.assign(L, normalize(JSON.parse(JSON.stringify(op.ledger)))); break; }
    case 'upsertValuation': upsert(L.valuations, op.valuation); break;
    case 'deleteValuation': L.valuations = L.valuations.filter((v) => v.id !== op.id); break;
    case 'upsertSecurity': upsert(L.securities, op.security); L.securities.sort((a, b) => a.name.localeCompare(b.name)); break;
    case 'deleteSecurity':
      if (!L.transactions.some((t) => t.inv?.security === op.id)) { L.securities = L.securities.filter((x) => x.id !== op.id); L.prices = L.prices.filter((p) => p.security !== op.id); }
      break;
    case 'setPrices':
      for (const p of op.prices) {
        const i = L.prices.findIndex((x) => x.security === p.security && x.date === p.date);
        if (i >= 0) L.prices[i] = p; else L.prices.push(p);
      }
      break;
    case 'deletePrice': L.prices = L.prices.filter((x) => !(x.security === op.security && x.date === op.date)); break;
    case 'bulkPatch': {
      const seen = new Set();
      for (const p of op.patches) {
        const t = L.transactions.find((x) => x.id === p.id); if (!t) continue;
        if ('category' in p && p.category && p.category !== t.category && !t.to && !seen.has(payeeKey(t.payee))) { seen.add(payeeKey(t.payee)); learnCategory(L, t.payee, p.category); }
        Object.assign(t, p);
        for (const k of Object.keys(p)) if (p[k] === undefined) delete t[k];
      }
      break;
    }
    case 'dismiss': if (!L.dismissed.includes(op.key)) L.dismissed.push(op.key); break;
    case 'undismiss': L.dismissed = L.dismissed.filter((k) => k !== op.key); break;
    case 'forgetLearn': delete L.learn[op.key]; break;
    case 'bulkDelete': { const ids = new Set(op.ids); L.transactions = L.transactions.filter((t) => !ids.has(t.id)); break; }
    case 'renamePayee': {
      for (const t of L.transactions) if ((t.payee || '') === op.from) t.payee = op.to;
      const p = L.payees.find((x) => x.name === op.from);
      if (p) { L.payees = L.payees.filter((x) => x !== p && x.name.toLowerCase() !== op.to.toLowerCase()); L.payees.push({ ...p, name: op.to }); }
      break;
    }
    case 'payeeCategory': for (const p of L.payees) if (op.names.includes(p.name) && p.kind !== 'transfer') p.category = op.category; break;
    case 'forgetPayee': L.payees = L.payees.filter((x) => x.name !== op.name); break;
    case 'mergeCategory': {
      for (const t of L.transactions) {
        if (t.category === op.from) t.category = op.into;
        if (t.splits) for (const sp of t.splits) if (sp.category === op.from) sp.category = op.into;
      }
      for (const s of L.schedules) if (s.template.category === op.from) s.template.category = op.into;
      for (const r of L.rules) if (r.category === op.from) r.category = op.into;
      for (const p of L.payees) if (p.category === op.from) p.category = op.into;
      for (const b of L.budgets) if (b.target === op.from) b.target = op.into;
      L.categories = L.categories.filter((c) => c.id !== op.from);
      break;
    }
    case 'upsertReport': upsert(L.reports, op.report); break;
    case 'deleteReport': L.reports = L.reports.filter((r) => r.id !== op.id); break;
    case 'upsertBudget': upsert(L.budgets, op.budget); break;
    case 'deleteBudget': L.budgets = L.budgets.filter((b) => b.id !== op.id); break;
    case 'upsertGoal': upsert(L.goals, op.goal); break;
    case 'deleteGoal': L.goals = L.goals.filter((g) => g.id !== op.id); break;
    case 'upsertRule': upsert(L.rules, op.rule); break;
    case 'deleteRule': L.rules = L.rules.filter((r) => r.id !== op.id); break;
    case 'orderRules': { const by = new Map(L.rules.map((r) => [r.id, r])); L.rules = [...op.ids.map((id) => by.get(id)).filter(Boolean), ...L.rules.filter((r) => !op.ids.includes(r.id))]; break; }
    case 'reconcile': {
      for (const t of L.transactions) if (op.ids.includes(t.id)) { t.rec = { ...(t.rec || {}), [op.account]: op.date }; t.cleared = true; }
      const a = accountById(L, op.account);
      if (a) a.reconciled = { date: op.date, balance: op.balance };
      break;
    }
    case 'upsertAccount': upsert(L.accounts, op.account); break;
    case 'wipe': { const keep = L.settings; Object.assign(L, emptyLedger(), { settings: keep }); break; }
    case 'setSettings': L.settings = { ...(L.settings || {}), ...op.settings }; break;
    case 'deleteAccount': {
      const id = op.id, uses = (t) => t.account === id || t.to === id;
      if (!op.purge && L.transactions.some(uses)) break;
      // purge: the account and everything that belongs to it or points at it
      L.accounts = L.accounts.filter((a) => a.id !== id);
      L.transactions = L.transactions.filter((t) => !uses(t));
      L.schedules = L.schedules.filter((s) => s.template.account !== id && s.template.to !== id);
      L.valuations = L.valuations.filter((v) => v.account !== id);
      L.rules = L.rules.filter((r) => r.to !== id && r.account !== id);
      for (const g of L.goals) if (g.accounts) g.accounts = g.accounts.filter((x) => x !== id);
      for (const p of L.payees) if (p.to === id) { delete p.to; if (p.kind === 'transfer') p.kind = 'out'; }
      for (const r of L.reports || []) if (r.account === id) r.account = '';
      break;
    }
    case 'audit': L.audit = [...(L.audit || []), op.entry].slice(-1000); break;
    case 'history': L.history = [...(L.history || []), ...(op.entries || [])].slice(-4000); break;
    case 'upsertCategory': upsert(L.categories, op.category); L.categories.sort((a, b) => a.name.localeCompare(b.name)); break;
    case 'deleteCategory':
      L.categories = L.categories.filter((c) => c.id !== op.id);
      for (const t of L.transactions) if (t.category === op.id) t.category = null;
      break;
    case 'upsertTxn': {
      const t = { ...op.txn };
      const existing = L.transactions.find((x) => x.id === t.id);
      if (!existing) t.seq = ++L.seq; else t.seq = existing.seq;
      if (existing && t.category && existing.category !== t.category && !t.to && !t.splits?.length) learnCategory(L, t.payee, t.category);
      upsert(L.transactions, t);
      rememberPayee(L, t);
      break;
    }
    case 'deleteTxn': L.transactions = L.transactions.filter((t) => t.id !== op.id); break;
    case 'upsertSchedule': upsert(L.schedules, op.schedule); break;
    case 'deleteSchedule': L.schedules = L.schedules.filter((s) => s.id !== op.id); break;
    case 'enterSchedule': {
      const s = L.schedules.find((x) => x.id === op.scheduleId);
      if (!s || s.next !== op.dueDate) break; // already entered elsewhere
      if (!op.skip && !L.transactions.some((t) => t.id === op.txn.id)) {
        applyOp(L, { type: 'upsertTxn', txn: op.txn });
      }
      advanceSchedule(s);
      break;
    }
    case 'importBatch': {
      for (const a of op.accounts) upsert(L.accounts, a);
      for (const c of op.categories) if (!L.categories.some((x) => x.id === c.id)) L.categories.push(c);
      L.categories.sort((a, b) => a.name.localeCompare(b.name));
      for (const t of op.transactions) applyOp(L, { type: 'upsertTxn', txn: t });
      break;
    }
    default: throw new Error('Unknown op ' + op.type);
  }
  return L;
}

function upsert(arr, rec) {
  const i = arr.findIndex((x) => x.id === rec.id);
  if (i >= 0) arr[i] = rec; else arr.push(rec);
}

function rememberPayee(L, t) {
  const name = (t.payee || '').trim();
  if (!name) return;
  const key = name.toLowerCase();
  const main = t.splits?.length ? [...t.splits].sort((a, b) => Math.abs(b.amount) - Math.abs(a.amount))[0] : null;
  const rec = {
    name,
    category: (main ? main.category : t.category) || null,
    amount: Math.abs(t.amount),
    kind: t.to ? 'transfer' : t.amount < 0 ? 'out' : 'in',
    to: t.to || null,
    account: t.account,
  };
  const i = L.payees.findIndex((p) => p.name.toLowerCase() === key);
  if (i >= 0) L.payees[i] = rec; else L.payees.push(rec);
}

export function findPayee(L, name) {
  const key = (name || '').trim().toLowerCase();
  return L.payees.find((p) => p.name.toLowerCase() === key) || null;
}

export function advanceSchedule(s) {
  // "How many times": count down the payments left
  if (s.remaining != null) {
    s.remaining -= 1;
    if (s.remaining <= 0) { s.remaining = 0; s.next = null; s.done = true; return; }
  }
  const n = addFrequency(s.next, s.freq, s.anchor);
  if (s.end && n > s.end) { s.next = null; s.done = true; } else s.next = n;
}

export function scheduleTxn(s, dueDate, L = null) {
  let amount = s.template.amount;
  // Loan interest: worked out from the balance owed the day before, at the loan's rate
  if (s.template.calc === 'loanInterest' && L) {
    const a = accountById(L, s.template.account);
    const owed = -balanceOf(L, s.template.account, new Date(Date.parse(dueDate) - 86400000).toISOString().slice(0, 10));
    amount = owed > 0 && a?.loan?.rate ? -Math.round((owed * a.loan.rate) / 1200) : 0;
  }
  return {
    id: `s-${s.id}-${dueDate}`,
    date: dueDate,
    account: s.template.account,
    amount,
    payee: s.template.payee || '',
    category: s.template.to ? null : s.template.category || null,
    memo: s.template.memo || '',
    to: s.template.to || null,
    cleared: false,
    scheduleId: s.id,
    ...(s.template.pin ? { pin: s.template.pin } : {}),
  };
}

export function dueSchedules(L, today, lookaheadDays = 0) {
  const limit = new Date(Date.parse(today) + lookaheadDays * 86400000).toISOString().slice(0, 10);
  return L.schedules.filter((s) => s.next && !s.done && s.next <= limit).sort((a, b) => a.next.localeCompare(b.next));
}

// Ops to enter every auto-enter schedule up to today (catches up missed periods).
export function autoEnterOps(L, today) {
  const copy = JSON.parse(JSON.stringify(L));
  const ops = [];
  let guard = 0;
  for (;;) {
    const s = copy.schedules.find((x) => x.auto && x.next && !x.done && x.next <= today);
    if (!s || guard++ > 1000) break;
    const op = { type: 'enterSchedule', scheduleId: s.id, dueDate: s.next, txn: scheduleTxn(s, s.next, copy) };
    applyOp(copy, op);
    ops.push(op);
  }
  return ops;
}

// ---------- registers & balances ----------
function sortKey(t) { return t.date + ':' + String(t.seq || 0).padStart(9, '0'); }

export function registerFor(L, accountId) {
  const acct = accountById(L, accountId);
  const rows = [];
  for (const t of L.transactions) {
    if (t.account === accountId) rows.push({ txn: t, amount: t.amount, other: t.to || null });
    else if (t.to === accountId) rows.push({ txn: t, amount: received(t), other: t.account });
  }
  rows.sort((a, b) => sortKey(a.txn).localeCompare(sortKey(b.txn)));
  let bal = acct?.opening || 0;
  for (const r of rows) { bal += r.amount; r.balance = bal; }
  return rows;
}

export function balanceOf(L, accountId, asOf = null) {
  const acct = accountById(L, accountId);
  let bal = acct?.opening || 0;
  for (const t of accountTxns(L, accountId)) {
    if (asOf && t.date > asOf) break;
    if (t.account === accountId) bal += t.amount;
    else if (t.to === accountId) bal += received(t);
  }
  return bal;
}

// ---------- import helpers ----------
// After importing several tabs, the same transfer usually exists twice (once in
// each tab, opposite signs). Find likely pairs so they can be merged.
export function findTransferPairs(txns, maxDays = 3) {
  const used = new Set();
  const pairs = [];
  const outs = txns.filter((t) => t.amount < 0 && !t.to).sort((a, b) => a.date.localeCompare(b.date));
  const ins = txns.filter((t) => t.amount > 0 && !t.to);
  const byAmount = new Map();
  for (const t of ins) {
    const k = t.amount;
    if (!byAmount.has(k)) byAmount.set(k, []);
    byAmount.get(k).push(t);
  }
  for (const o of outs) {
    const cands = (byAmount.get(-o.amount) || []).filter((i) => !used.has(i.id) && i.account !== o.account);
    let best = null, bestGap = Infinity;
    for (const i of cands) {
      const gap = Math.abs(Date.parse(i.date) - Date.parse(o.date)) / 86400000;
      if (gap <= maxDays && gap < bestGap) { best = i; bestGap = gap; }
    }
    if (best) {
      used.add(best.id);
      pairs.push({ out: o, in: best, gap: bestGap, likely: bestGap === 0 || looksLikeTransfer(o) || looksLikeTransfer(best) });
    }
  }
  return pairs;
}

function looksLikeTransfer(t) {
  return /transfer|\btfr\b|\bto\b|\bfrom\b|isa|saving|standing order|\bs\/?o\b/i.test((t.payee || '') + ' ' + (t.memo || ''));
}

// Merge a pair into a single transfer transaction (kept on the paying side).
export function mergePair(txns, pair) {
  const merged = {
    ...pair.out,
    to: pair.in.account,
    category: null,
  };
  return txns.filter((t) => t.id !== pair.in.id).map((t) => (t.id === pair.out.id ? merged : t));
}

// ---------- account details & tax ----------
export const TAX_FREE_TYPES = ['isa', 'pension'];
export const isTaxFree = (a) => (a.taxFree === undefined ? TAX_FREE_TYPES.includes(a.type) : !!a.taxFree);

export const TAX_TAGS = { interest: 'Savings interest', dividend: 'Dividends', giftaid: 'Gift Aid donations' };
export function guessTaxTag(name) {
  if (/dividend/i.test(name)) return 'dividend';
  if (/gift ?aid/i.test(name)) return 'giftaid';
  if (/interest/i.test(name) && !/paid|charge|mortgage|loan|card/i.test(name)) return 'interest';
  return null;
}
export function categoryTax(c) { return c ? (c.tax === undefined ? guessTaxTag(c.name) : c.tax) : null; }

// UK tax year: 6 April to 5 April. Returns the starting calendar year.
export function taxYearOf(isoDate) {
  const y = +isoDate.slice(0, 4);
  return isoDate.slice(5) >= '04-06' ? y : y - 1;
}
export const taxYearLabel = (y) => `${y}/${String((y + 1) % 100).padStart(2, '0')}`;
export const taxYearRange = (y) => [`${y}-04-06`, `${y + 1}-04-05`];

// Allowances in pence. Check gov.uk each April: these change with budgets.
export const PSA = { basic: 100000, higher: 50000, additional: 0 };
export function dividendAllowance(y) {
  if (y >= 2024) return 50000;
  if (y === 2023) return 100000;
  if (y >= 2018) return 200000;
  return 500000;
}
export const ISA_ALLOWANCE = 2000000;

// Interest & dividends per account for a tax year, plus ISA subscriptions.
export function taxYearReport(L, y) {
  const [from, to] = taxYearRange(y);
  const cats = new Map(L.categories.map((c) => [c.id, categoryTax(c)]));
  const rows = new Map();
  let isaSubs = 0, giftaid = 0;
  const isaRows = new Map();
  for (const t of L.transactions) {
    if (t.date < from || t.date > to) continue;
    let tag = null;
    for (const p of parts(t)) {
      const tg = cats.get(p.category);
      if (!tg) continue;
      tag = tg;
      const v = toBase(L, p.amount, currencyOf(L, t.account));
      if (tg === 'giftaid') { giftaid += Math.abs(v); continue; }
      const a = accountById(L, t.account);
      if (!a) continue;
      // planning as a couple: your partner's accounts aren't yours for tax, joint ones are half
      const share = !L.settings?.couple?.on ? 1 : a.owner === 'partner' ? 0 : a.owner === 'joint' ? 0.5 : 1;
      if (!share) continue;
      const r = rows.get(a.id) || { account: a, taxFree: isTaxFree(a), interest: 0, dividend: 0 };
      r[tg] += Math.round(v * share);
      rows.set(a.id, r);
    }
    if (tag === 'giftaid') tag = null;
    // ISA subscriptions: money paid into an ISA, not interest/dividends, not ISA-to-ISA transfers
    const into = t.to ? accountById(L, t.to) : t.amount > 0 ? accountById(L, t.account) : null;
    if (into && into.type === 'isa' && !tag && !(t.inv && t.inv.action !== 'fee') && !(L.settings?.couple?.on && into.owner === 'partner')) {
      const from = t.to ? accountById(L, t.account) : null;
      if (from && from.type === 'isa') continue;
      const amt = Math.abs(t.to ? toBase(L, received(t), currencyOf(L, t.to)) : toBase(L, t.amount, currencyOf(L, t.account)));
      isaSubs += amt;
      isaRows.set(into.id, (isaRows.get(into.id) || 0) + amt);
    }
  }
  const list = [...rows.values()].sort((a, b) => a.account.name.localeCompare(b.account.name));
  const taxable = list.filter((r) => !r.taxFree);
  return {
    year: y, from, to,
    accounts: list,
    interest: taxable.reduce((s, r) => s + r.interest, 0),
    dividend: taxable.reduce((s, r) => s + r.dividend, 0),
    taxFreeIncome: list.filter((r) => r.taxFree).reduce((s, r) => s + r.interest + r.dividend, 0),
    isaSubs,
    giftaid,
    isaByAccount: [...isaRows.entries()].map(([id, amt]) => ({ account: accountById(L, id), amount: amt })),
  };
}

export function taxYearsWithData(L, today) {
  const ys = new Set([taxYearOf(today)]);
  for (const t of L.transactions) ys.add(taxYearOf(t.date));
  return [...ys].sort((a, b) => b - a);
}

// ---------- report helpers ----------
export function monthKey(iso) { return iso.slice(0, 7); }
export function monthsBetween(fromISO, toISO) {
  const out = [];
  let [y, m] = fromISO.split('-').map(Number);
  const [ty, tm] = toISO.split('-').map(Number);
  while (y < ty || (y === ty && m <= tm)) { out.push(`${y}-${String(m).padStart(2, '0')}`); m++; if (m > 12) { m = 1; y++; } }
  return out;
}
function monthEnd(key) { const [y, m] = key.split('-').map(Number); return new Date(Date.UTC(y, m, 0)).toISOString().slice(0, 10); }

// Net worth at each month end (open + closed accounts, so history is right).
export function netWorthSeries(L, today) {
  if (!L.transactions.length) return [];
  const dates = L.transactions.map((t) => t.date).sort();
  const months = monthsBetween(dates[0], today);
  const deltas = new Map();
  const add = (k, v) => deltas.set(k, (deltas.get(k) || 0) + v);
  const first = new Map();
  const counted = new Map(L.accounts.map((a) => [a.id, inNetWorth(a)]));
  const val = (id, minor) => (counted.get(id) ? toBase(L, minor, currencyOf(L, id)) : 0);
  for (const t of L.transactions) {
    for (const id of [t.account, t.to]) if (id && (!first.has(id) || t.date < first.get(id))) first.set(id, t.date);
    let v = val(t.account, t.amount);
    if (t.to) v += val(t.to, received(t));
    if (v) add(monthKey(t.date), v);
  }
  // An account's opening balance counts from its first transaction.
  for (const a of L.accounts) add(monthKey(first.get(a.id) || dates[0]), val(a.id, a.opening || 0));
  let run = 0;
  return months.map((k) => {
    run += deltas.get(k) || 0;
    const end = monthEnd(k);
    return { month: k, date: end > today ? today : end, value: run };
  });
}

export function cashflow(L, from, to) {
  const months = monthsBetween(from, to);
  const m = new Map(months.map((k) => [k, { month: k, in: 0, out: 0 }]));
  for (const t of L.transactions) {
    if (t.to || t.date < from || t.date > to) continue;
    const r = m.get(monthKey(t.date));
    if (!r) continue;
    for (const p of parts(t)) {
      const v = toBase(L, p.amount, currencyOf(L, t.account));
      if (v > 0) r.in += v; else r.out -= v;
    }
  }
  return months.map((k) => m.get(k));
}

export function spendingByCategory(L, from, to, { group = true } = {}) {
  const sums = new Map();
  for (const t of L.transactions) {
    if (t.to || t.date < from || t.date > to) continue;
    for (const p of parts(t)) {
      if (p.amount >= 0) continue;
      let name = categoryName(L, p.category) || 'Uncategorised';
      if (group) name = name.split(':')[0].trim();
      sums.set(name, (sums.get(name) || 0) - toBase(L, p.amount, currencyOf(L, t.account)));
    }
  }
  return [...sums.entries()].map(([name, value]) => ({ name, value })).sort((a, b) => b.value - a.value);
}

// Transactions in a spending/income category group (the part before ":"), for drill-down.
export function categoryDetail(L, group, from, to, { kind = 'out' } = {}) {
  const rows = [];
  const subs = new Map();
  const months = new Map(monthsBetween(from, to).map((k) => [k, 0]));
  for (const t of L.transactions) {
    if (t.to || t.date < from || t.date > to) continue;
    let inRow = 0;
    for (const p of parts(t)) {
      if (kind === 'out' ? p.amount >= 0 : p.amount <= 0) continue;
      const name = categoryName(L, p.category) || 'Uncategorised';
      const top = name.split(':')[0].trim();
      if (top !== group) continue;
      const v = Math.abs(toBase(L, p.amount, currencyOf(L, t.account)));
      inRow += v;
      const sub = name.includes(':') ? name.split(':').slice(1).join(':').trim() : '(general)';
      subs.set(sub, (subs.get(sub) || 0) + v);
      const k = monthKey(t.date);
      if (months.has(k)) months.set(k, months.get(k) + v);
    }
    if (inRow) rows.push({ txn: t, value: inRow });
  }
  rows.sort((a, b) => b.txn.date.localeCompare(a.txn.date));
  return {
    rows,
    total: rows.reduce((s, r) => s + r.value, 0),
    subs: [...subs.entries()].map(([name, value]) => ({ name, value })).sort((a, b) => b.value - a.value),
    months: [...months.entries()].map(([month, value]) => ({ month, value })),
  };
}

// ---------- search ----------
// q: { text, account, category (id or "group:<name>" or "none"), from, to, min, max, kind: all|out|in|transfer }
export function searchTransactions(L, q) {
  const text = (q.text || '').trim().toLowerCase();
  const min = q.min !== '' && q.min !== undefined && q.min !== null ? Math.abs(q.min) : null;
  const max = q.max !== '' && q.max !== undefined && q.max !== null ? Math.abs(q.max) : null;
  const out = [];
  for (const t of L.transactions) {
    if (q.from && t.date < q.from) continue;
    if (q.to && t.date > q.to) continue;
    if (q.account && t.account !== q.account && t.to !== q.account) continue;
    const kind = t.to ? 'transfer' : t.amount < 0 ? 'out' : 'in';
    if (q.kind && q.kind !== 'all' && q.kind !== kind) continue;
    if (q.category) {
      const cats = t.splits?.length ? t.splits.map((p) => p.category) : [t.category];
      if (q.category === 'none') { if (t.to || cats.some(Boolean)) continue; }
      else if (q.category.startsWith('group:')) { if (!cats.some((c) => { const n = categoryName(L, c); return n && n.split(':')[0].trim() === q.category.slice(6); })) continue; }
      else if (!cats.includes(q.category)) continue;
    }
    // amount as seen from the chosen account, else the paying side
    const amt = q.account && t.to === q.account && t.account !== q.account ? received(t) : t.amount;
    const abs = Math.abs(amt);
    if (min !== null && abs < min) continue;
    if (max !== null && abs > max) continue;
    if (text) {
      const hay = [t.payee, t.memo, categoryName(L, t.category), ...(t.splits || []).map((p) => categoryName(L, p.category) + ' ' + (p.memo || '')), accountById(L, t.account)?.name, t.to ? accountById(L, t.to)?.name : '', (abs / 100).toFixed(2)].join(' ').toLowerCase();
      if (!text.split(/\s+/).every((w) => hay.includes(w))) continue;
    }
    out.push({ txn: t, amount: amt, account: q.account && t.to === q.account && t.account !== q.account ? q.account : t.account });
  }
  out.sort((a, b) => b.txn.date.localeCompare(a.txn.date) || (b.txn.seq || 0) - (a.txn.seq || 0));
  return out;
}
