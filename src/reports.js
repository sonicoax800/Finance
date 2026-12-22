// Custom reports: income and spending by month, period comparisons, payees. Amounts in pence (pounds).
import { categoryName, parts, toBase, currencyOf, monthsBetween, monthKey } from './ledger.js';

const nameOf = (L, id, group) => { const n = categoryName(L, id) || 'Uncategorised'; return group ? n.split(':')[0].trim() : n; };
function* lines(L, from, to, account) {
  for (const t of L.transactions) {
    if (t.to || t.date < from || t.date > to) continue;
    if (account && t.account !== account) continue;
    for (const p of parts(t)) yield { t, p, v: toBase(L, p.amount, currencyOf(L, t.account)) };
  }
}

// Rows of categories × months. Income rows first, then spending.
export function monthlyReport(L, { from, to, account = '', group = true }) {
  const months = monthsBetween(from, to);
  const idx = new Map(months.map((m, i) => [m, i]));
  const rows = new Map();
  for (const { t, p, v } of lines(L, from, to, account)) {
    const n = nameOf(L, p.category, group);
    const r = rows.get(n) || { name: n, cells: months.map(() => 0), total: 0 };
    r.cells[idx.get(monthKey(t.date))] += v; r.total += v;
    rows.set(n, r);
  }
  const all = [...rows.values()];
  const income = all.filter((r) => r.total > 0).sort((a, b) => b.total - a.total);
  const spending = all.filter((r) => r.total <= 0).sort((a, b) => a.total - b.total);
  const sum = (rs) => months.map((_, i) => rs.reduce((s, r) => s + r.cells[i], 0));
  const inc = sum(income), sp = sum(spending);
  return { months, income, spending, totals: { income: inc, spending: sp, net: inc.map((x, i) => x + sp[i]) } };
}

// This period against the same length of time a year earlier.
export function compareReport(L, { from, to, account = '', group = true }) {
  const shift = (d) => `${+d.slice(0, 4) - 1}${d.slice(4)}`.replace(/-02-29$/, '-02-28');
  const pf = shift(from), pt = shift(to);
  const map = new Map();
  const add = (n, k, v) => { const r = map.get(n) || { name: n, now: 0, before: 0 }; r[k] += v; map.set(n, r); };
  for (const { p, v } of lines(L, from, to, account)) add(nameOf(L, p.category, group), 'now', v);
  for (const { p, v } of lines(L, pf, pt, account)) add(nameOf(L, p.category, group), 'before', v);
  const rows = [...map.values()].map((r) => ({ ...r, change: r.now - r.before, pct: r.before ? (r.now - r.before) / Math.abs(r.before) : null }));
  rows.sort((a, b) => Math.abs(b.now) + Math.abs(b.before) - (Math.abs(a.now) + Math.abs(a.before)));
  return { from, to, prevFrom: pf, prevTo: pt, rows };
}

export function payeeReport(L, { from, to, account = '' }) {
  const map = new Map();
  for (const t of L.transactions) {
    if (t.to || t.date < from || t.date > to) continue;
    if (account && t.account !== account) continue;
    const n = (t.payee || '(no payee)').trim();
    const k = n.toLowerCase();
    const v = toBase(L, t.amount, currencyOf(L, t.account));
    const r = map.get(k) || { name: n, count: 0, out: 0, in: 0, last: '' };
    r.count++; if (v < 0) r.out -= v; else r.in += v; if (t.date > r.last) r.last = t.date;
    map.set(k, r);
  }
  return [...map.values()].sort((a, b) => b.out + b.in - (a.out + a.in));
}

export function toCSV(rows) {
  return rows.map((r) => r.map((c) => {
    const s = c == null ? '' : String(c);
    return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  }).join(',')).join('\r\n');
}
