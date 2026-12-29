// Delete one account's transactions between two dates. Only that account changes: a transfer to or
// from another account is kept there as an ordinary payment, so the other account's figures stay.
import { fmt, fmtDate, todayISO, accountById, balanceOf, received } from './ledger.js';

// what deleting would do: entries only in this account go; transfers stay in the other account
export function rangePlan(L, acct, from, to) {
  const inRange = (t) => (!from || t.date >= from) && (!to || t.date <= to);
  const hits = L.transactions.filter((t) => (t.account === acct || t.to === acct) && inRange(t));
  const remove = [], keep = [];
  let effect = 0; // the change to this account's balance
  for (const t of hits) {
    if (!t.to) { remove.push(t.id); effect += t.amount; continue; }
    const { toAmount, ...plain } = t;
    if (t.account === acct) { effect += t.amount; keep.push({ ...plain, account: t.to, to: null, amount: received(t), category: null, memo: [t.memo, `was a transfer from ${accountById(L, acct)?.name || 'another account'}`].filter(Boolean).join(' · ') }); }
    else { effect += received(t); keep.push({ ...plain, to: null, category: null, memo: [t.memo, `was a transfer to ${accountById(L, acct)?.name || 'another account'}`].filter(Boolean).join(' · ') }); }
  }
  const reconciled = hits.filter((t) => t.reconciled).length;
  return { hits, remove, keep, effect, reconciled, first: hits.map((t) => t.date).sort()[0] || null, last: hits.map((t) => t.date).sort().pop() || null };
}

export function installDeleteRange(api) {
  const { esc, $ } = api;
  const L = () => api.L;
  api.deleteRange = (id) => {
    const a = accountById(L(), id); if (!a) return;
    const all = L().transactions.filter((t) => t.account === id || t.to === id).map((t) => t.date).sort();
    const wrap = api.modal(`Delete transactions: ${a.name}`, `<form class="form dr-form">
      <p class="small">Only ${esc(a.name)} changes. Choose the dates; both are included. Leave From empty to start at the first transaction${all[0] ? ` (${fmtDate(all[0])})` : ''}.</p>
      <label><span>From</span><input type="date" name="from"></label>
      <label><span>To</span><input type="date" name="to" required max="${todayISO()}"></label>
      <label class="check"><input type="checkbox" name="keepBal" checked> Keep today's balance the same (the opening balance takes up what's deleted)</label>
      <div class="dr-sum small" aria-live="polite">Choose a date to see what will be deleted.</div>
      <div class="buttons"><button class="danger" type="submit" disabled>Delete</button></div></form>`);
    const form = $('form', wrap), btn = $('button[type=submit]', form), sum = $('.dr-sum', form);
    let plan = null;
    const show = () => {
      const from = form.from.value || null, to = form.to.value || null;
      if (!to) { plan = null; btn.disabled = true; sum.textContent = 'Choose a date to see what will be deleted.'; return; }
      if (from && from > to) { plan = null; btn.disabled = true; sum.textContent = 'From must be before To.'; return; }
      plan = rangePlan(L(), id, from, to);
      const n = plan.hits.length;
      btn.disabled = !n;
      btn.textContent = n ? `Delete ${n} transaction${n === 1 ? '' : 's'}` : 'Delete';
      sum.innerHTML = !n ? 'No transactions in those dates.' : `<b>${n} transaction${n === 1 ? '' : 's'}</b>, ${fmtDate(plan.first)} to ${fmtDate(plan.last)}, together ${fmt(plan.effect)} on this account.${plan.keep.length ? ` ${plan.keep.length} ${plan.keep.length === 1 ? 'is a transfer' : 'are transfers'} with another account: ${plan.keep.length === 1 ? 'it stays' : 'they stay'} there as ordinary payment${plan.keep.length === 1 ? '' : 's'}, so that account doesn't change.` : ''}${plan.reconciled ? ` ${plan.reconciled} ${plan.reconciled === 1 ? 'has' : 'have'} been reconciled.` : ''}<br>${form.keepBal.checked ? `Today's balance stays ${fmt(balanceOf(L(), id, todayISO()))}.` : `Today's balance changes by ${fmt(-plan.effect)}.`}`;
    };
    ['input', 'change'].forEach((ev) => form.addEventListener(ev, show));
    form.addEventListener('submit', (e) => {
      e.preventDefault(); if (!plan?.hits.length) return;
      const n = plan.hits.length;
      if (!confirm(`Permanently delete ${n} transaction${n === 1 ? '' : 's'} from ${a.name}, ${fmtDate(plan.first)} to ${fmtDate(plan.last)}? You can undo straight afterwards; after that they're gone.`)) return;
      const ops = [];
      if (plan.remove.length) ops.push({ type: 'bulkDelete', ids: plan.remove });
      for (const t of plan.keep) ops.push({ type: 'upsertTxn', txn: t });
      if (form.keepBal.checked && plan.effect) ops.push({ type: 'upsertAccount', account: { ...a, opening: (a.opening || 0) + plan.effect } });
      api.store.apply(...ops);
      api.closeModal();
      api.toast(`${n} transaction${n === 1 ? '' : 's'} deleted`);
    });
  };
}
