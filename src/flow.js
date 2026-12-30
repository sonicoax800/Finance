// Where money comes from and where it goes, for one year: the last 12 months from your transactions,
// or a year of your income plan. Amounts in pence; plan years in today's money.
import { spendingByCategory, categoryName, toBase, currencyOf, parts } from './ledger.js';
const top = (list, n, other = 'Other') => {
  const s = [...list].filter((x) => x.value > 0).sort((a, b) => b.value - a.value);
  if (s.length <= n) return s;
  const rest = s.slice(n - 1).reduce((t, x) => t + x.value, 0);
  return [...s.slice(0, n - 1), { name: other, value: rest }];
};

export function flowLast12(L, today) {
  const end = today;
  const d = new Date(Date.parse(today)); d.setUTCFullYear(d.getUTCFullYear() - 1); d.setUTCDate(d.getUTCDate() + 1);
  const from = d.toISOString().slice(0, 10);
  const ins = new Map();
  for (const t of L.transactions) {
    if (t.to || t.date < from || t.date > end) continue;
    for (const p of parts(t)) {
      if (p.amount <= 0) continue;
      const name = (categoryName(L, p.category) || 'Other income').split(':')[0].trim();
      ins.set(name, (ins.get(name) || 0) + toBase(L, p.amount, currencyOf(L, t.account)));
    }
  }
  const inList = top([...ins.entries()].map(([name, value]) => ({ name, value })), 5, 'Other income');
  const outList = top(spendingByCategory(L, from, end), 6);
  const tin = inList.reduce((t, x) => t + x.value, 0), tout = outList.reduce((t, x) => t + x.value, 0);
  if (tin > tout) outList.push({ name: 'Saved', value: tin - tout, saved: true });
  else if (tout > tin) inList.push({ name: 'From savings', value: tout - tin, savings: true });
  return { from, to: end, ins: inList, outs: outList, total: Math.max(tin, tout), saved: tin - tout };
}

export function flowPlanYear(T, row) {
  if (!row) return null;
  const k = row.k || 1, f = Math.max(row.frac, 0.01);
  const real = (v) => Math.round((v || 0) / k / f);
  const ins = [];
  if (row.state) ins.push({ name: 'State Pension', value: real(row.state) });
  if (row.db - (row.ann || 0) > 0) ins.push({ name: (T.finals?.length || 0) > 1 ? 'Final salary pensions' : 'Final salary', value: real(row.db - (row.ann || 0)) });
  if (row.ann) ins.push({ name: 'Annuity', value: real(row.ann) });
  for (const s of T.srcs || []) {
    const p = row.per?.[s.id];
    if (!p || !(p.cash > 0)) continue;
    const free = s.kind === 'pot' ? p.free || 0 : 0;
    if (free > 0) ins.push({ name: `${s.a.name}, tax-free`, value: real(free) });
    if (p.cash - free > 0) ins.push({ name: s.a.name, value: real(p.cash - free) });
  }
  for (const l of row.lumps || []) if (l.spare > 0) ins.push({ name: 'Tax-free cash', value: real(l.spare) });
  const tin = ins.reduce((t, x) => t + x.value, 0);
  const outs = [];
  if (row.tax > 0) outs.push({ name: 'Tax', value: real(row.tax), tax: true });
  const oneOff = real(row.oneOff), care = real(row.care);
  const spend = Math.max(0, Math.min(tin - real(row.tax), real(row.target)) - oneOff - care);
  // split everyday spending like your costs plan, if you have one
  const lines = T.costs?.lines || [], la = lines.reduce((t, x) => t + x.annual, 0);
  if (la > 0) top(lines.map((x) => ({ name: x.name, value: x.annual })), 5).forEach((x) => outs.push({ name: x.name, value: Math.round(spend * x.value / la) }));
  else outs.push({ name: 'Spending', value: spend });
  if (care) outs.push({ name: 'Care', value: care });
  if (oneOff) outs.push({ name: 'One-off costs', value: oneOff, oneOff: true });
  const tout = outs.reduce((t, x) => t + x.value, 0);
  if (tin - tout > 1000) outs.push({ name: 'Left over', value: tin - tout, saved: true });
  const short = Math.max(0, tout - tin);
  if (short > 1000) ins.push({ name: 'Short', value: short, short: true });
  return { label: row.label, age: row.age, ins: ins.filter((x) => x.value > 0), outs: outs.filter((x) => x.value > 0), total: Math.max(tin, tout), short };
}
