// History of one transaction, account, valuation or share (#/history/<t|a|v|s>/<id>), and deleted
// transactions to put back (#/deleted).
import { fmt, fmtDate, accountById } from './ledger.js';
import { historyOf, undoChange, deletedTxns } from './history.js';

const LABELS = { date: 'Date', amount: 'Amount', payee: 'Payee', category: 'Category', memo: 'Memo', account: 'Account', to: 'Transfer to', cleared: 'Cleared', splits: 'Split', refund: 'Refund', inv: 'Investment', name: 'Name', value: 'Value', note: 'Note', closed: 'Closed', opening: 'Opening balance', type: 'Type', ticker: 'Share code', isin: 'ISIN', refundOf: 'Refund of', check: 'Cheque number', reconciled: 'Reconciled' };
const INV = { action: 'Action', units: 'Units', price: 'Price', fees: 'Charges', cost: 'Cost', income: 'Income', security: 'Share' };
const KIND_NAME = { t: 'transaction', a: 'account', v: 'valuation', s: 'investment' };

export function installHistory(api) {
  const { esc, actions, views } = api;
  const L = () => api.L;
  const when = (iso) => { const d = new Date(iso); return `${d.toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' })}, ${d.toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' })}`; };
  const show = (f, v) => {
    const l = L();
    if (v === null || v === undefined || v === '') return '—';
    if (f === 'amount' || f === 'value' || f === 'opening' || f === 'fees' || f === 'cost' || f === 'income') return fmt(v);
    if (f === 'date') return fmtDate(v);
    if (f === 'category') return esc(l.categories.find((c) => c.id === v)?.name || 'a category');
    if (f === 'account' || f === 'to') return esc(accountById(l, v)?.name || 'an account');
    if (f === 'security') return esc(l.securities.find((s) => s.id === v)?.name || 'a share');
    if (f === 'price') return '£' + (+v).toLocaleString('en-GB', { minimumFractionDigits: 2, maximumFractionDigits: 4 });
    if (typeof v === 'boolean') return v ? 'yes' : 'no';
    if (f === 'splits') return `${v.length} part${v.length === 1 ? '' : 's'}`;
    if (f === 'refund') return v.got ? 'arrived' : 'expected';
    if (typeof v === 'object') return 'set';
    return esc(String(v)).slice(0, 80);
  };
  const lines = (d) => {
    const out = [];
    for (const [f, [a, b]] of Object.entries(d || {})) {
      if (f === 'inv' && a && b && typeof a === 'object' && typeof b === 'object') {
        for (const k of new Set([...Object.keys(a), ...Object.keys(b)])) if (JSON.stringify(a[k]) !== JSON.stringify(b[k])) out.push(`${INV[k] || k}: ${show(k, a[k])} → ${show(k, b[k])}`);
      } else out.push(`${LABELS[f] || f}: ${show(f, a)} → ${show(f, b)}`);
    }
    return out;
  };
  const titleOf = (k, r) => {
    if (!r) return 'Deleted';
    if (k === 't') return `${esc(r.payee || 'Transaction')}, ${fmtDate(r.date)}`;
    if (k === 'v') return `Valuation ${fmtDate(r.date)}`;
    return esc(r.name || '');
  };
  const coll = { t: 'transactions', a: 'accounts', v: 'valuations', s: 'securities' };
  const op = (k, r) => ({ t: { type: 'upsertTxn', txn: r }, a: { type: 'upsertAccount', account: r }, v: { type: 'upsertValuation', valuation: r }, s: { type: 'upsertSecurity', security: r } })[k];

  views.history = (arg) => {
    const [k, id] = String(arg || '').split('~');
    const l = L(), cur = (l[coll[k]] || []).find((x) => x.id === id) || null;
    const H = historyOf(l, k, id);
    const back = k === 't' && cur ? `#/acct/${cur.account}` : k === 'a' ? `#/acct/${id}` : k === 's' ? `#/security/${id}` : '#/activity';
    const rows = H.map((e, i) => {
      const detail = e.op === 'change' ? lines(e.d) : e.op === 'add' ? ['Added'] : ['Deleted'];
      const canUndo = cur && e.op === 'change' && i < 50;
      const canRestore = !cur && e.op === 'delete' && i === 0;
      return `<li class="hi-e"><i class="hi-dot ${e.op}"></i><div><b>${e.op === 'add' ? 'Added' : e.op === 'delete' ? 'Deleted' : lines(e.d).length === 1 ? esc((LABELS[Object.keys(e.d)[0]] || 'Details') + ' changed') : 'Changed'}</b>
        <small>${when(e.at)} · ${esc(e.dev || '')}${e.what && e.op !== 'change' ? ` · ${esc(e.what)}` : ''}</small>
        ${e.op === 'change' ? `<ul class="hi-d">${detail.map((x) => `<li>${x}</li>`).join('')}</ul>` : ''}
        ${canUndo ? `<button class="hi-b" data-act="hiUndo" data-k="${k}" data-id="${id}" data-i="${i}">Change back</button>` : ''}${canRestore ? `<button class="hi-b" data-act="hiRestore" data-k="${k}" data-id="${id}">Put it back</button>` : ''}</div></li>`;
    }).join('');
    const imported = k === 't' && cur?.imported && !H.some((e) => e.op === 'add');
    return `<header><a href="${back}" class="back">‹ Back</a></header><h1 class="pad">${cur ? titleOf(k, cur) : `Deleted ${KIND_NAME[k] || ''}`}</h1>
      <p class="pad al-sub">History of this ${KIND_NAME[k] || 'item'}</p>
      <ul class="list hi-list al-first">${rows || `<li class="empty">No changes recorded yet${imported ? '. It came in by import.' : '.'}</li>`}${imported ? '<li class="hi-e"><i class="hi-dot add"></i><div><b>Added</b><small>By import</small></div></li>' : ''}</ul>
      <p class="foot pad">Each change from version 1.93 on is kept with what it was before and after, on whichever device made it, in your OneDrive file (the latest 4,000 changes). Older changes are in the Activity log in More, without the before and after.</p>`;
  };
  actions.hiUndo = (el) => {
    const { k, id } = el.dataset, l = L();
    const e = historyOf(l, k, id)[+el.dataset.i], cur = (l[coll[k]] || []).find((x) => x.id === id);
    if (!e || !cur) return;
    if (!confirm(`Change back: ${lines(e.d).map((x) => x.replace(/<[^>]+>/g, '')).join('; ')}?`)) return;
    api.store.apply(op(k, undoChange(cur, e)));
    api.toast('Changed back');
  };
  actions.hiRestore = (el) => {
    const { k, id } = el.dataset;
    const e = historyOf(L(), k, id).find((x) => x.op === 'delete');
    if (!e?.b) return;
    if (k === 't' && !accountById(L(), e.b.account)) { alert('Its account has been deleted, so it can\u2019t be put back.'); return; }
    api.store.apply(op(k, e.b));
    api.toast('Put back');
  };

  views.deleted = () => {
    const D = deletedTxns(L()).slice(0, 200);
    return `<header><a href="#/activity" class="back">‹ Activity log</a></header><h1 class="pad">Deleted transactions</h1><p class="pad al-sub">Put back one you didn't mean to delete</p>
      <ul class="list al-first">${D.map((e) => `<li><div class="row"><span class="p"><b>${esc(e.b.payee || 'Transaction')}</b><small>${fmtDate(e.b.date)} · ${esc(accountById(L(), e.b.account)?.name || 'deleted account')} · deleted ${when(e.at)}</small></span>
        <span class="a"><b>${fmt(e.b.amount)}</b><button class="hi-b" data-act="hiRestore" data-k="t" data-id="${e.id}">Put back</button></span></div></li>`).join('') || '<li class="empty">Nothing deleted since version 1.93.</li>'}</ul>`;
  };

  api.txnHooks.push((wrap, t, existing) => {
    if (!existing) return;
    const n = historyOf(L(), 't', existing.id).length;
    const btns = wrap.querySelector('form .buttons'); if (!btns) return;
    btns.insertAdjacentHTML('afterend', `<p class="hi-link"><a href="#/history/t~${existing.id}" data-hi>History${n ? ` · ${n} change${n === 1 ? '' : 's'}` : ''}</a></p>`);
    wrap.querySelector('[data-hi]').addEventListener('click', () => api.closeModal());
  });
}
