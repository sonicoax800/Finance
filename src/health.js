// Check-up: things in the ledger worth a look, and suggestions the app can act on.
// Pure functions over the ledger; the screen is in ui-health.js.
import { accountById, addFrequency, categoryName, payeeKey, toBase, currencyOf } from './ledger.js';

const DAY = 86400000;
const days = (a, b) => Math.round((Date.parse(b) - Date.parse(a)) / DAY);
const median = (xs) => { const s = [...xs].sort((a, b) => a - b); const m = s.length >> 1; return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2; };
const isOff = (L, key) => (L.dismissed || []).includes(key);
const usable = (L, t) => !t.inv && !accountById(L, t.account)?.closed;

// ---------- 1. data health ----------

// Ordinary payments and receipts with no category, grouped by payee
export function uncategorised(L) {
  const groups = new Map();
  for (const t of L.transactions) {
    if (t.to || t.inv || t.category || t.splits?.length || !t.amount) continue;
    const k = payeeKey(t.payee) || '(no payee)';
    const g = groups.get(k) || { key: k, payee: t.payee || '', ids: [], total: 0, last: '' };
    g.ids.push(t.id); g.total += toBase(L, t.amount, currencyOf(L, t.account)); if (t.date > g.last) { g.last = t.date; g.payee = t.payee || g.payee; }
    groups.set(k, g);
  }
  return [...groups.values()].sort((a, b) => b.ids.length - a.ids.length || b.last.localeCompare(a.last));
}

// The same payment entered twice: same account, amount and payee, a day apart at most.
// Lines the bank itself marked as different (separate statement IDs), or that were both
// ticked off on a statement, are left alone.
export function historyDuplicates(L) {
  const by = new Map();
  for (const t of L.transactions) {
    if (t.inv || !t.amount) continue;
    const k = `${t.account}|${t.to || ''}|${t.amount}|${payeeKey(t.payee)}`;
    (by.get(k) || by.set(k, []).get(k)).push(t);
  }
  const out = [];
  for (const list of by.values()) {
    if (list.length < 2) continue;
    list.sort((a, b) => a.date.localeCompare(b.date));
    for (let i = 1; i < list.length; i++) {
      const a = list[i - 1], b = list[i];
      if (days(a.date, b.date) > 1) continue;
      if (a.fitid && b.fitid && a.fitid !== b.fitid) continue;
      if (a.rec && b.rec) continue;
      const key = 'dup:' + [a.id, b.id].sort().join('+');
      if (!isOff(L, key)) out.push({ key, a, b });
      i++; // a pair at a time
    }
  }
  return out.sort((x, y) => y.b.date.localeCompare(x.b.date));
}

// A transfer entered as two unlinked payments: money out of one account and the same
// amount into another within 4 days, where at least one side looks like a transfer.
const XFER = /\b(transfer|tfr|trf|xfer|to a\/c|from a\/c|internal|savings|isa)\b/i;
export function oneSidedTransfers(L) {
  const cand = L.transactions.filter((t) => !t.to && !t.inv && !t.splits?.length && t.amount && usable(L, t));
  const looks = (t, other) => {
    const cat = categoryName(L, t.category) || '';
    const name = accountById(L, other.account)?.name || '';
    const hay = `${t.payee || ''} ${t.memo || ''} ${cat}`;
    return !t.category || XFER.test(hay) || (name.length > 3 && hay.toLowerCase().includes(name.toLowerCase()));
  };
  // money in, grouped by amount, so each payment out only looks at receipts of the same amount
  const ins = new Map();
  for (const t of cand.filter((t) => t.amount > 0).sort((a, b) => a.date.localeCompare(b.date))) (ins.get(t.amount) || ins.set(t.amount, []).get(t.amount)).push(t);
  const used = new Set(), out = [];
  for (const o of cand.filter((t) => t.amount < 0).sort((a, b) => a.date.localeCompare(b.date))) {
    const same = ins.get(-o.amount); if (!same) continue;
    const sameCur = (i) => currencyOf(L, i.account) === currencyOf(L, o.account);
    const m = same.find((i) => !used.has(i.id) && i.account !== o.account && Math.abs(days(o.date, i.date)) <= 4 && sameCur(i)
      && (looks(o, i) || looks(i, o)));
    if (!m) continue;
    const key = 'xfer:' + [o.id, m.id].sort().join('+');
    if (isOff(L, key)) continue;
    used.add(m.id); out.push({ key, out: o, in: m });
  }
  return out.sort((x, y) => y.out.date.localeCompare(x.out.date));
}

// Transfers pointing at an account that no longer exists
export function brokenTransfers(L) {
  return L.transactions.filter((t) => (t.to && !accountById(L, t.to)) || !accountById(L, t.account));
}

// Accounts in use that haven't been checked against a statement for two months
export function unreconciled(L, today) {
  const out = [];
  for (const a of L.accounts) {
    if (a.closed || ['pension', 'property', 'vehicle'].includes(a.type)) continue;
    const recent = L.transactions.some((t) => (t.account === a.id || t.to === a.id) && days(t.date, today) <= 90 && t.date <= today);
    if (!recent) continue;
    const last = a.reconciled?.date;
    if (last && days(last, today) <= 62) continue;
    if (isOff(L, 'rec:' + a.id + ':' + (last || ''))) continue;
    out.push({ key: 'rec:' + a.id + ':' + (last || ''), account: a, last });
  }
  return out;
}

// ---------- 2. regular payments not yet scheduled ----------
const FREQ_GAPS = [
  ['weekly', 6, 8], ['fortnightly', 13, 15], ['fourweekly', 27, 29], ['monthly', 26, 35],
  ['quarterly', 84, 98], ['sixmonthly', 173, 193], ['yearly', 350, 380],
];
export function findRecurring(L, today) {
  const since = new Date(Date.parse(today) - 800 * DAY).toISOString().slice(0, 10);
  const groups = new Map();
  for (const t of L.transactions) {
    if (t.inv || !t.amount || t.date < since || t.date > today || !usable(L, t)) continue;
    const pk = payeeKey(t.payee); if (!pk && !t.to) continue;
    const k = `${t.account}|${t.to || ''}|${pk}`;
    (groups.get(k) || groups.set(k, []).get(k)).push(t);
  }
  const scheduled = (t) => L.schedules.some((s) => s.next && !s.done && (s.template.account === t.account || s.template.to === t.account)
    && ((t.to && (s.template.to === t.to || s.template.account === t.to)) || (!t.to && payeeKey(s.template.payee) === payeeKey(t.payee))));
  const out = [];
  for (const [k, list0] of groups) {
    const list = [];
    for (const t of list0.sort((a, b) => a.date.localeCompare(b.date))) if (!list.length || list[list.length - 1].date !== t.date) list.push(t);
    if (list.length < 2) continue;
    const gaps = list.slice(1).map((t, i) => days(list[i].date, t.date));
    const g = median(gaps.slice(-6));
    const f = FREQ_GAPS.find(([, lo, hi]) => g >= lo && g <= hi);
    if (!f) continue;
    const [freq, lo, hi] = f;
    const recent = gaps.slice(-6);
    if (recent.filter((x) => x >= lo - 2 && x <= hi + 2).length < Math.ceil(recent.length * 0.75)) continue;
    const need = freq === 'yearly' || freq === 'sixmonthly' ? 2 : freq === 'quarterly' ? 3 : 3;
    if (list.length < need) continue;
    // monthly vs every 4 weeks: monthly payments keep roughly the same day of the month
    if (freq === 'monthly' || freq === 'fourweekly') {
      const ds = list.slice(-4).map((t) => +t.date.slice(8));
      const spread = Math.max(...ds) - Math.min(...ds);
      if (freq === 'fourweekly' && spread <= 4) continue;
    }
    const last = list[list.length - 1];
    if (days(last.date, today) > g * 1.5 + 5) continue; // stopped
    if (scheduled(last)) continue;
    const key = 'recur:' + k;
    if (isOff(L, key)) continue;
    const amts = list.slice(-3).map((t) => t.amount);
    const mid = median(amts);
    if (amts.some((a) => Math.sign(a) !== Math.sign(mid) || Math.abs(a - mid) > Math.abs(mid) * 0.25)) continue;
    const fixed = amts.every((a) => a === amts[0]);
    const anchor = +last.date.slice(8);
    let next = addFrequency(last.date, freq, anchor);
    while (next <= today) next = addFrequency(next, freq, anchor);
    out.push({ key, freq, fixed, count: list.length, last, next, anchor, amount: last.amount,
      template: { account: last.account, amount: last.amount, payee: last.payee || '', category: last.to ? null : last.category || null, memo: '', to: last.to || null } });
  }
  return out.sort((a, b) => a.next.localeCompare(b.next));
}

// ---------- 3. category rules ----------
// (a) payees the user has recategorised to the same category at least twice;
// (b) payees whose history mostly uses one category with a few odd ones out.
export function ruleSuggestions(L) {
  const ruled = (name) => L.rules.some((r) => r.text && `${name}`.toLowerCase().includes(r.text.toLowerCase()));
  const out = [], seen = new Set();
  for (const [k, v] of Object.entries(L.learn || {})) {
    if (v.n < 2 || !categoryName(L, v.category) || ruled(v.name) || isOff(L, 'rule:' + k)) continue;
    const others = L.transactions.filter((t) => !t.to && !t.splits?.length && payeeKey(t.payee) === k && t.category !== v.category);
    out.push({ key: 'rule:' + k, pk: k, kind: 'learned', payee: v.name, category: v.category, times: v.n, others: others.map((t) => t.id) });
    seen.add(k);
  }
  const by = new Map();
  for (const t of L.transactions) {
    if (t.to || t.inv || t.splits?.length || !t.category) continue;
    const k = payeeKey(t.payee); if (!k || seen.has(k)) continue;
    (by.get(k) || by.set(k, []).get(k)).push(t);
  }
  for (const [k, list] of by) {
    if (list.length < 4 || isOff(L, 'mix:' + k) || ruled(list[0].payee)) continue;
    const counts = new Map();
    for (const t of list) counts.set(t.category, (counts.get(t.category) || 0) + 1);
    if (counts.size < 2) continue;
    const [top, n] = [...counts].sort((a, b) => b[1] - a[1])[0];
    if (n / list.length < 0.75) continue;
    const odd = list.filter((t) => t.category !== top);
    out.push({ key: 'mix:' + k, pk: k, kind: 'mixed', payee: list.sort((a, b) => b.date.localeCompare(a.date))[0].payee, category: top, total: list.length, others: odd.map((t) => t.id),
      oddCats: [...new Set(odd.map((t) => t.category))] });
  }
  return out;
}

export function checkup(L, today) {
  // A transfer entered on both sides is listed once, as a transfer to link, not as uncategorised
  const oneSided = oneSidedTransfers(L);
  const inPairs = new Set(oneSided.flatMap((p) => [p.out.id, p.in.id]));
  const unc = uncategorised(L).map((g) => ({ ...g, ids: g.ids.filter((id) => !inPairs.has(id)) })).filter((g) => g.ids.length);
  const r = {
    uncategorised: unc,
    duplicates: historyDuplicates(L),
    oneSided,
    broken: brokenTransfers(L),
    reconcile: unreconciled(L, today),
    recurring: findRecurring(L, today),
    rules: ruleSuggestions(L),
  };
  r.problems = unc.reduce((s, g) => s + g.ids.length, 0) + r.duplicates.length + r.oneSided.length + r.broken.length;
  r.suggestions = r.recurring.length + r.rules.length;
  return r;
}
