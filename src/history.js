// What changed in each transaction, account, valuation and share, with the before and after, so one change
// can be undone or a deleted transaction put back. Kept in the ledger (your OneDrive file) as L.history.
export const HISTORY_MAX = 4000;
const KINDS = { t: 'transactions', a: 'accounts', v: 'valuations', s: 'securities' };
const SKIP = new Set(['seq', 'look', 'updated']);
const clone = (x) => (x == null ? x : JSON.parse(JSON.stringify(x)));

// the records a batch of changes touches: [kind, id]
export function touched(ops) {
  const out = [];
  for (const o of ops) {
    if (o.type === 'upsertTxn') out.push(['t', o.txn?.id]);
    else if (o.type === 'deleteTxn') out.push(['t', o.id]);
    else if (o.type === 'bulkDelete') for (const id of o.ids || []) out.push(['t', id]);
    else if (o.type === 'bulkPatch') for (const p of o.patches || []) out.push(['t', p.id]);
    else if (o.type === 'upsertAccount') out.push(['a', o.account?.id]);
    else if (o.type === 'upsertValuation') out.push(['v', o.valuation?.id]);
    else if (o.type === 'deleteValuation') out.push(['v', o.id]);
    else if (o.type === 'upsertSecurity') out.push(['s', o.security?.id]);
  }
  const seen = new Set();
  return out.filter(([k, id]) => id && !seen.has(k + id) && seen.add(k + id));
}
export function snapshot(L, list) {
  const m = new Map();
  for (const [k, id] of list) m.set(k + '|' + id, clone((L[KINDS[k]] || []).find((x) => x.id === id) || null));
  return m;
}
export function diff(a, b) {
  const d = {};
  for (const k of new Set([...Object.keys(a || {}), ...Object.keys(b || {})])) {
    if (SKIP.has(k)) continue;
    const x = a?.[k], y = b?.[k];
    if (JSON.stringify(x) !== JSON.stringify(y)) d[k] = [x === undefined ? null : x, y === undefined ? null : y];
  }
  return d;
}
// entries for one batch, from the records before and after it
export function entries(before, after, { at, dev, what }) {
  const out = [];
  const many = before.size > 20;
  for (const [key, b] of before) {
    const [k, id] = key.split('|'), a = after.get(key);
    if (!b && !a) continue;
    if (!b) { if (!many) out.push({ at, dev, k, id, op: 'add', what }); continue; }
    if (!a) { out.push({ at, dev, k, id, op: 'delete', b, what }); continue; }
    const d = diff(b, a);
    if (Object.keys(d).length) out.push({ at, dev, k, id, op: 'change', d, what: many ? what : undefined });
  }
  return out.slice(0, 600);
}
export const historyOf = (L, k, id) => (L.history || []).filter((e) => e.k === k && e.id === id).reverse();
// the record with one change undone (only the fields that change touched)
export function undoChange(cur, e) {
  const r = { ...cur };
  for (const [f, [old]] of Object.entries(e.d || {})) { if (old === null) delete r[f]; else r[f] = clone(old); }
  return r;
}
export const deletedTxns = (L) => {
  const have = new Set(L.transactions.map((t) => t.id));
  const seen = new Set();
  return [...(L.history || [])].reverse().filter((e) => e.k === 't' && e.op === 'delete' && !have.has(e.id) && !seen.has(e.id) && seen.add(e.id));
};
