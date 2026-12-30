// Rules for imported transactions: conditions that must all match, then actions. Checked top to
// bottom; the first rule that matches wins. Older rules (just "description contains") still work.
export const COND_KINDS = {
  text: 'Payee or description contains', memo: 'Memo contains', over: 'Amount at least', under: 'Amount at most',
  account: 'Account is', dir: 'Money in or out', days: 'Day of the month',
};
const low = (s) => String(s || '').toLowerCase();
// a rule's conditions, old or new shape
export const condsOf = (r) => {
  const c = { ...(r.conds || {}) };
  if (r.text && c.text == null) c.text = r.text;
  return c;
};
export function ruleMatches(r, line) {
  const c = condsOf(r);
  const keys = Object.keys(c).filter((k) => c[k] !== '' && c[k] != null);
  if (!keys.length) return false;
  const amt = Math.abs(line.amount || 0), day = +String(line.date || '').slice(8, 10);
  for (const k of keys) {
    const v = c[k];
    if (k === 'text' && !`${low(line.payee)} ${low(line.memo)} ${low(line.raw)}`.includes(low(v))) return false;
    if (k === 'memo' && !low(line.memo).includes(low(v))) return false;
    if (k === 'over' && !(amt >= v)) return false;
    if (k === 'under' && !(amt <= v)) return false;
    if (k === 'account' && line.account !== v) return false;
    if (k === 'dir' && (v === 'in' ? !(line.amount > 0) : !(line.amount < 0))) return false;
    if (k === 'days' && v && (day < (v.from || 1) || day > (v.to || 31))) return false;
  }
  return true;
}
export const firstRule = (L, line) => (L.rules || []).find((r) => !r.off && ruleMatches(r, line)) || null;
// past transactions a rule would match, leaving splits, investment trades and the other side of transfers alone
export function pastMatches(L, r) {
  return L.transactions.filter((t) => !t.splits?.length && !t.inv && !t.scheduleId && ruleMatches(r, t));
}
// what the rule would change on one transaction
export function ruleOps(L, r, t) {
  const n = { ...t };
  if (r.to && r.to !== t.account) { n.to = r.to; n.category = null; }
  else if (r.category) { n.category = r.category; if (!r.to) n.to = t.to; }
  if (r.rename) n.payee = r.rename;
  if (r.look) n.look = true;
  if (r.note) n.memo = t.memo ? (t.memo.includes(r.note) ? t.memo : `${t.memo} · ${r.note}`) : r.note;
  return n;
}
export function describeRule(L, r, names) {
  const c = condsOf(r), bits = [];
  const gbp = (p) => '£' + (p / 100).toLocaleString('en-GB', { minimumFractionDigits: p % 100 ? 2 : 0 });
  if (c.text) bits.push(`“${c.text}”`);
  if (c.memo) bits.push(`memo “${c.memo}”`);
  if (c.over != null && c.under != null) bits.push(`${gbp(c.over)} to ${gbp(c.under)}`);
  else if (c.over != null) bits.push(`${gbp(c.over)} or more`);
  else if (c.under != null) bits.push(`up to ${gbp(c.under)}`);
  if (c.account) bits.push(`in ${names.account(c.account)}`);
  if (c.dir) bits.push(c.dir === 'in' ? 'money in' : 'money out');
  if (c.days) bits.push(`day ${c.days.from || 1}–${c.days.to || 31}`);
  const then = [];
  if (r.to) then.push(`transfer to ${names.account(r.to)}`); else if (r.category) then.push(names.category(r.category));
  if (r.rename) then.push(`payee “${r.rename}”`);
  if (r.look) then.push('to look at');
  if (r.note) then.push(`note “${r.note}”`);
  return { when: bits.join(', ') || 'Nothing set', then: then.join(', ') || 'Nothing set' };
}
