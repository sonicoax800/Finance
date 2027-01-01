// Checks the ledger file is sound: on loading, and before every save.
// Problems that would damage the file stop the save; smaller ones are listed in Check-up.
const LISTS = ['accounts', 'categories', 'transactions', 'schedules', 'valuations', 'securities', 'prices', 'budgets', 'goals', 'rules', 'reports'];
const ISO = /^\d{4}-\d\d-\d\d$/;

export function checkFile(L) {
  const fatal = [], warn = [];
  if (!L || typeof L !== 'object') return { fatal: ['The file is empty or not readable.'], warn, ok: false };
  for (const k of LISTS) if (L[k] !== undefined && !Array.isArray(L[k])) fatal.push(`The ${k} list is damaged.`);
  if (fatal.length) return { fatal, warn, ok: false };
  const accts = new Set((L.accounts || []).map((a) => a.id));
  const ids = new Set();
  let dup = 0, badAmount = 0, badDate = 0, noAccount = 0, badTo = 0, badSplit = 0;
  for (const t of L.transactions || []) {
    if (!t || !t.id) { fatal.push('A transaction has no id.'); break; }
    if (ids.has(t.id)) dup++; ids.add(t.id);
    if (!Number.isFinite(t.amount) || !Number.isInteger(t.amount)) badAmount++;
    if (!ISO.test(t.date || '')) badDate++;
    if (!accts.has(t.account)) noAccount++;
    if (t.to && !accts.has(t.to)) badTo++;
    if (t.splits?.length && t.splits.reduce((s, p) => s + (p.amount || 0), 0) !== t.amount) badSplit++;
  }
  if (badAmount) fatal.push(`${badAmount} transaction${badAmount > 1 ? 's have' : ' has'} an amount that isn't a whole number of pence.`);
  if (badDate) fatal.push(`${badDate} transaction${badDate > 1 ? 's have' : ' has'} a missing or broken date.`);
  if (dup) warn.push({ id: 'dupId', text: `${dup} transaction${dup > 1 ? 's share' : ' shares'} an id with another.` });
  if (noAccount) warn.push({ id: 'noAccount', text: `${noAccount} transaction${noAccount > 1 ? 's belong' : ' belongs'} to an account that no longer exists.` });
  if (badTo) warn.push({ id: 'badTo', text: `${badTo} transfer${badTo > 1 ? 's go' : ' goes'} to an account that no longer exists.` });
  if (badSplit) warn.push({ id: 'badSplit', text: `${badSplit} split transaction${badSplit > 1 ? 's don\'t' : ' doesn\'t'} add up to its total.` });
  const cats = new Set((L.categories || []).map((c) => c.id));
  const orphanCat = (L.transactions || []).filter((t) => t.category && !cats.has(t.category)).length;
  if (orphanCat) warn.push({ id: 'orphanCat', text: `${orphanCat} transaction${orphanCat > 1 ? 's use' : ' uses'} a category that was deleted; they show as uncategorised.` });
  const badSched = (L.schedules || []).filter((s) => !s.template || !accts.has(s.template.account)).length;
  if (badSched) warn.push({ id: 'badSched', text: `${badSched} schedule${badSched > 1 ? 's are' : ' is'} for an account that no longer exists.` });
  const badVal = (L.valuations || []).filter((v) => !accts.has(v.account)).length;
  if (badVal) warn.push({ id: 'badVal', text: `${badVal} valuation${badVal > 1 ? 's belong' : ' belongs'} to an account that no longer exists.` });
  return { fatal, warn, ok: !fatal.length, counts: { transactions: (L.transactions || []).length, accounts: accts.size } };
}

// Safe repairs for the warnings: drop records pointing at nothing, clear dead categories, renumber duplicate ids.
export function repairOps(L) {
  const accts = new Set(L.accounts.map((a) => a.id));
  const cats = new Set(L.categories.map((c) => c.id));
  const seen = new Set(); const ops = [];
  const del = L.transactions.filter((t) => !accts.has(t.account)).map((t) => t.id);
  if (del.length) ops.push({ type: 'bulkDelete', ids: del });
  for (const t of L.transactions) {
    if (!accts.has(t.account)) continue;
    let fix = null;
    if (seen.has(t.id)) fix = { ...(fix || t), id: t.id + '-' + Math.random().toString(36).slice(2, 6) };
    seen.add(t.id);
    if (t.to && !accts.has(t.to)) fix = { ...(fix || t), to: null, toAmount: null };
    if (t.category && !cats.has(t.category)) fix = { ...(fix || t), category: null };
    if (fix) ops.push({ type: 'upsertTxn', txn: fix });
  }
  for (const s of L.schedules) if (!s.template || !accts.has(s.template.account)) ops.push({ type: 'deleteSchedule', id: s.id });
  for (const v of L.valuations) if (!accts.has(v.account)) ops.push({ type: 'deleteValuation', id: v.id });
  return ops;
}

// A one-line description of a batch of changes, for the activity log.
const NAMES = {
  upsertTxn: 'transaction', deleteTxn: 'deleted a transaction', bulkDelete: 'deleted transactions', bulkPatch: 'changed transactions', importBatch: 'imported transactions',
  upsertAccount: 'account', deleteAccount: 'deleted an account', upsertCategory: 'category', deleteCategory: 'deleted a category', mergeCategory: 'merged categories',
  upsertSchedule: 'schedule', deleteSchedule: 'deleted a schedule', enterSchedule: 'entered a scheduled payment', upsertValuation: 'valuation', deleteValuation: 'deleted a valuation',
  upsertSecurity: 'investment', setPrices: 'prices', upsertBudget: 'budget', upsertGoal: 'goal', upsertRule: 'rule', orderRules: 'rule', reconcile: 'reconciled', setSettings: 'settings',
  replaceAll: 'restored a copy', wipe: 'deleted all data', renamePayee: 'renamed a payee', upsertReport: 'report',
};
export function describeOps(ops) {
  const parts = new Map();
  for (const o of ops) {
    if (o.type === 'audit' || o.type === 'history') continue;
    let n = NAMES[o.type] || o.type;
    if (o.type === 'upsertTxn') n = `${o.txn?.payee ? o.txn.payee + ' ' : ''}£${(Math.abs(o.txn?.amount || 0) / 100).toLocaleString('en-GB', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}${o.txn?.date ? ' on ' + new Date(o.txn.date + 'T12:00:00Z').toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' }) : ''}`;
    if (o.type === 'upsertAccount') n = `account ${o.account?.name || ''}`;
    if (o.type === 'bulkDelete') n = `deleted ${o.ids?.length || 0} transactions`;
    if (o.type === 'importBatch') n = `imported ${o.txns?.length || o.transactions?.length || ''} transactions`.replace('  ', ' ');
    if (o.type === 'setSettings') n = `settings: ${Object.keys(o.settings || {}).join(', ')}`;
    parts.set(n, (parts.get(n) || 0) + 1);
  }
  return [...parts].map(([n, c]) => (c > 1 ? `${n} ×${c}` : n)).join('; ').slice(0, 200);
}
