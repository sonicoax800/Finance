// Renewals: contracts and deals coming to an end, from renewal dates on Documents, maturity dates on accounts,
// and ones you add. What you paid last time (and the time before) is found from payments to the same payee.
import { payeeWords } from './bankimport.js';

const DAY = 86400000;
export const daysTo = (iso, today) => Math.round((Date.parse(iso) - Date.parse(today)) / DAY);
export const addMonths = (iso, n) => { const d = new Date(iso + 'T12:00:00Z'); const day = d.getUTCDate(); d.setUTCDate(1); d.setUTCMonth(d.getUTCMonth() + n); const last = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 0)).getUTCDate(); d.setUTCDate(Math.min(day, last)); return d.toISOString().slice(0, 10); };

// payments that look like this renewal: the payee shares a word with the provider or name (or the words you gave)
export function paymentsFor(L, r, today) {
  const words = new Set(payeeWords(r.payee || r.provider || r.name || ''));
  if (!words.size) return [];
  const from = addMonths(today, -26);
  return L.transactions.filter((t) => t.amount < 0 && !t.to && !t.inv && t.date >= from && t.date <= today
    && payeeWords(t.payee || '').some((w) => words.has(w))).sort((a, b) => b.date.localeCompare(a.date));
}
// what it cost last time and the time before, yearly or monthly
export function costOf(L, r, today) {
  const P = paymentsFor(L, r, today);
  if (r.cost) return { cost: r.cost, per: r.per || 'year', prev: r.prevCost || null, from: 'you' };
  if (!P.length) return null;
  const last = P[0];
  // monthly if there are payments in each of the last three months or so
  const recent = P.filter((t) => daysTo(last.date, t.date) <= 100);
  const monthly = recent.length >= 3;
  if (monthly) {
    const yearAgo = P.find((t) => { const d = daysTo(last.date, t.date); return d >= 330 && d <= 400; });
    return { cost: -last.amount, per: 'month', prev: yearAgo ? -yearAgo.amount : null, date: last.date, from: 'payments' };
  }
  const prev = P.find((t) => { const d = daysTo(last.date, t.date); return d >= 300 && d <= 430; });
  return { cost: -last.amount, per: 'year', prev: prev ? -prev.amount : null, date: last.date, from: 'payments' };
}
// every renewal, soonest first
export function renewalsList(L, today) {
  const out = [];
  for (const r of L.settings?.renewals || []) if (r.renew && !r.off) out.push({ ...r, kind: 'own', key: 'r:' + r.id });
  for (const d of L.settings?.docs || []) if (d.renew) out.push({ id: d.id, key: 'd:' + d.id, kind: 'doc', name: d.name, provider: d.provider || '', renew: d.renew, account: d.account, group: d.group, every: 12 });
  for (const a of L.accounts) if (!a.closed && a.maturity && daysTo(a.maturity, today) >= -30) out.push({ id: a.id, key: 'a:' + a.id, kind: 'account', name: a.name, provider: a.institution || '', renew: a.maturity, account: a.id, what: 'Matures' });
  for (const r of out) { r.days = daysTo(r.renew, today); r.c = r.kind === 'account' ? null : costOf(L, r, today); }
  return out.sort((a, b) => a.renew.localeCompare(b.renew));
}
export const doneList = (L) => [...(L.settings?.renewDone || [])].sort((a, b) => b.date.localeCompare(a.date));
