import {
  ACCOUNT_TYPES, FREQUENCIES, uid, fmt, fmtDate, todayISO, parseMoney, addFrequency, accountById, categoryName,
  findOrCreateCategory, findPayee, registerFor, balanceOf, dueSchedules, scheduleTxn, autoEnterOps,
  findTransferPairs, mergePair, emptyLedger,
} from './ledger.js';
import { readWorkbook, guessMapping, headerLabels, buildAccountImport, buildExport } from './excel.js';

const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const $ = (sel, root = document) => root.querySelector(sel);
const $$ = (sel, root = document) => [...root.querySelectorAll(sel)];
const poundsInput = (p) => (p === null || p === undefined ? '' : (Math.abs(p) / 100).toFixed(2));

let store, ctx, importState = null;

export function startUI(_store, _ctx) {
  store = _store; ctx = _ctx;
  store.on(() => render());
  window.addEventListener('hashchange', render);
  document.addEventListener('visibilitychange', async () => {
    if (document.visibilityState === 'visible') {
      try { await store.refresh(); runAutoEntries(); } catch (e) { /* offline: keep current copy */ }
    }
  });
  runAutoEntries();
  render();
}

function runAutoEntries() {
  const ops = autoEnterOps(store.ledger, todayISO());
  if (ops.length) { store.apply(...ops); toast(`Entered ${ops.length} scheduled transaction${ops.length > 1 ? 's' : ''}`); }
}

// ---------------------------------------------------------------- shell
function route() { return (location.hash.slice(2) || '').split('/'); }

function render() {
  const app = $('#app');
  const [view, arg] = route();
  const L = store.ledger;
  let body;
  if (view === 'acct' && accountById(L, arg)) body = registerView(arg);
  else if (view === 'bills') body = billsView();
  else if (view === 'more') body = moreView();
  else if (view === 'import') body = importView();
  else if (view === 'categories') body = categoriesView();
  else body = accountsView();
  const scroll = window.scrollY;
  const keepScroll = app.dataset.view === location.hash;
  app.dataset.view = location.hash;
  app.innerHTML = `
    ${ctx.demo ? '<div class="demo">Demo mode: sample data, nothing is saved</div>' : ''}
    <main>${body}</main>
    <nav class="tabs">
      ${tab('', 'Accounts', view === '' || view === 'acct')}
      ${tab('bills', 'Scheduled', view === 'bills')}
      ${tab('more', 'More', ['more', 'import', 'categories'].includes(view))}
    </nav>
    ${statusPill()}`;
  if (keepScroll) window.scrollTo(0, scroll);
  bind(app);
}

function tab(r, label, on) { return `<a href="#/${r}" class="${on ? 'on' : ''}">${label}</a>`; }

function statusPill() {
  if (store.status === 'saving') return '<div class="pill">Saving…</div>';
  if (store.status === 'error') return `<div class="pill err">Not saved: ${esc(store.error)} <button data-act="retry">Retry</button></div>`;
  return '';
}

// Simple delegated actions: data-act="name" data-id="..."
const actions = {};
function bind(root) {
  $$('[data-act]', root).forEach((el) => {
    const ev = el.tagName === 'FORM' ? 'submit' : el.tagName === 'SELECT' || el.type === 'checkbox' || el.type === 'file' ? 'change' : el.tagName === 'INPUT' ? 'input' : 'click';
    el.addEventListener(ev, (e) => {
      if (ev === 'submit' || el.tagName === 'A' || el.tagName === 'BUTTON') e.preventDefault();
      actions[el.dataset.act]?.(el, e);
    });
  });
}
actions.retry = () => store.save();

// ---------------------------------------------------------------- accounts
function accountsView() {
  const L = store.ledger;
  const today = todayISO();
  if (!L.accounts.length) {
    return `<header><h1>Accounts</h1></header>
      <div class="empty">
        <p>No accounts yet.</p>
        <button class="primary" data-act="newAccount">Add an account</button>
        <a class="btn" href="#/import">Import from my Excel workbook</a>
      </div>`;
  }
  const open = L.accounts.filter((a) => !a.closed);
  const net = open.reduce((s, a) => s + balanceOf(L, a.id, today), 0);
  const due = dueSchedules(L, today, 0).filter((s) => !s.auto);
  const groups = {};
  for (const a of open) (groups[a.type] ||= []).push(a);
  const closed = L.accounts.filter((a) => a.closed);
  return `<header><h1>Accounts</h1><button class="icon" data-act="newAccount" aria-label="Add account">＋</button></header>
    <section class="card net"><span>Net worth</span><strong class="${net < 0 ? 'neg' : ''}">${fmt(net)}</strong></section>
    ${due.length ? `<a class="banner" href="#/bills">${due.length} scheduled payment${due.length > 1 ? 's' : ''} due — review</a>` : ''}
    ${Object.keys(ACCOUNT_TYPES).filter((t) => groups[t]).map((t) => `
      <h2>${ACCOUNT_TYPES[t]}</h2>
      <ul class="list">${groups[t].map((a) => acctRow(a, today)).join('')}</ul>`).join('')}
    ${closed.length ? `<details><summary>Closed accounts (${closed.length})</summary><ul class="list">${closed.map((a) => acctRow(a, today)).join('')}</ul></details>` : ''}
    <button class="fab" data-act="newTxn" aria-label="New transaction">＋</button>`;
}
function acctRow(a, today) {
  const b = balanceOf(store.ledger, a.id, today);
  return `<li><a href="#/acct/${a.id}" class="row"><span>${esc(a.name)}</span><span class="amt ${b < 0 ? 'neg' : ''}">${fmt(b)}</span></a></li>`;
}

// ---------------------------------------------------------------- register
function registerView(id) {
  const L = store.ledger;
  const a = accountById(L, id);
  const today = todayISO();
  const q = (sessionStorage.getItem('q:' + id) || '').toLowerCase();
  let rows = registerFor(L, id).reverse();
  if (q) rows = rows.filter((r) => [r.txn.payee, r.txn.memo, categoryName(L, r.txn.category), accountById(L, r.other)?.name, fmt(Math.abs(r.amount))].join(' ').toLowerCase().includes(q));
  const bal = balanceOf(L, id, today);
  const all = balanceOf(L, id);
  return `<header><a href="#/" class="back">‹ Accounts</a><button class="link" data-act="editAccount" data-id="${id}">Edit</button></header>
    <section class="card reg-head">
      <h1>${esc(a.name)}</h1>
      <div class="bal ${bal < 0 ? 'neg' : ''}">${fmt(bal)}</div>
      ${all !== bal ? `<div class="sub">${fmt(all)} including future-dated</div>` : ''}
    </section>
    <input class="search" type="search" placeholder="Search payee, category, amount" value="${esc(q)}" data-act="search" data-id="${id}">
    <ul class="list reg">
      ${rows.map((r) => regRow(r, today)).join('') || '<li class="empty">No transactions</li>'}
      <li class="row opening"><span>Opening balance</span><span class="amt">${fmt(a.opening || 0)}</span></li>
    </ul>
    <button class="fab" data-act="newTxn" data-account="${id}" aria-label="New transaction">＋</button>`;
}
function regRow(r, today) {
  const L = store.ledger, t = r.txn;
  const label = r.other ? `${r.amount < 0 ? '→' : '←'} ${esc(accountById(L, r.other)?.name || '?')}` : esc(categoryName(L, t.category));
  return `<li><a href="#" class="row txn ${t.date > today ? 'future' : ''}" data-act="editTxn" data-id="${t.id}">
    <span class="d">${fmtDate(t.date)}</span>
    <span class="p"><b>${esc(t.payee || (r.other ? 'Transfer' : '—'))}</b><small>${label}${t.memo ? ' · ' + esc(t.memo) : ''}</small></span>
    <span class="a"><b class="${r.amount < 0 ? 'neg' : 'pos'}">${fmt(r.amount)}</b><small>${fmt(r.balance)}</small></span></a></li>`;
}
actions.search = (el) => {
  sessionStorage.setItem('q:' + el.dataset.id, el.value);
  clearTimeout(actions._st);
  actions._st = setTimeout(() => { render(); const s = $('.search'); s.focus(); s.setSelectionRange(s.value.length, s.value.length); }, 250);
};

// ---------------------------------------------------------------- modal helpers
function modal(title, inner, onMount) {
  closeModal();
  const wrap = document.createElement('div');
  wrap.className = 'modal';
  wrap.innerHTML = `<div class="sheet" role="dialog" aria-label="${esc(title)}">
      <div class="sheet-head"><button class="link" data-close>Cancel</button><h3>${esc(title)}</h3><span></span></div>
      ${inner}</div>`;
  document.body.appendChild(wrap);
  document.body.classList.add('locked');
  wrap.addEventListener('click', (e) => { if (e.target === wrap || e.target.hasAttribute('data-close')) closeModal(); });
  onMount?.(wrap);
  return wrap;
}
function closeModal() { $('.modal')?.remove(); document.body.classList.remove('locked'); }

function accountOptions(selected, exclude) {
  return store.ledger.accounts.filter((a) => (!a.closed || a.id === selected) && a.id !== exclude)
    .map((a) => `<option value="${a.id}" ${a.id === selected ? 'selected' : ''}>${esc(a.name)}</option>`).join('');
}
function categoryOptions(selected) {
  return `<option value="">— None —</option>` + store.ledger.categories
    .map((c) => `<option value="${c.id}" ${c.id === selected ? 'selected' : ''}>${esc(c.name)}</option>`).join('') +
    `<option value="__new">＋ New category…</option>`;
}
function onNewCategory(sel) {
  sel.addEventListener('change', () => {
    if (sel.value !== '__new') return;
    const name = prompt('New category name (use “Group: Name” to group, e.g. “Bills: Electric”)');
    if (!name?.trim()) { sel.value = ''; return; }
    const exists = store.ledger.categories.find((c) => c.name.toLowerCase() === name.trim().toLowerCase());
    const cat = exists || { id: uid('c'), name: name.trim() };
    if (!exists) store.apply({ type: 'upsertCategory', category: cat });
    sel.innerHTML = categoryOptions(cat.id);
  });
}

// ---------------------------------------------------------------- transaction editor
// Shared by transactions and schedules. Transfers are stored once, on the paying account,
// with a negative amount and `to` set to the receiving account.
function txnForm(t, opts = {}) {
  const kind = t.to ? 'transfer' : t.amount > 0 ? 'in' : 'out';
  const accts = store.ledger.accounts.filter((a) => !a.closed);
  const defaultTo = t.to || accts.find((a) => a.id !== t.account)?.id;
  return `<form class="form" data-kind="${kind}">
    <div class="seg">
      ${['out', 'in', 'transfer'].map((k) => `<label><input type="radio" name="kind" value="${k}" ${k === kind ? 'checked' : ''}><span>${{ out: 'Payment', in: 'Deposit', transfer: 'Transfer' }[k]}</span></label>`).join('')}
    </div>
    <label class="big">£<input name="amount" inputmode="decimal" autocomplete="off" placeholder="0.00" value="${esc(poundsInput(t.amount || null))}" required></label>
    <label><span class="lab-acct">${kind === 'transfer' ? 'From' : 'Account'}</span><select name="account">${accountOptions(t.account)}</select></label>
    <label class="only-transfer"><span>To</span><select name="to">${accountOptions(defaultTo)}</select></label>
    <label><span>Payee</span><input name="payee" list="payees" autocomplete="off" value="${esc(t.payee)}" placeholder="${kind === 'transfer' ? 'Optional' : 'Who'}"></label>
    <datalist id="payees">${store.ledger.payees.map((p) => `<option value="${esc(p.name)}">`).join('')}</datalist>
    <label class="not-transfer"><span>Category</span><select name="category">${categoryOptions(t.category)}</select></label>
    ${opts.schedule ? '' : `<label><span>Date</span><input type="date" name="date" value="${esc(t.date)}" required></label>`}
    <label><span>Memo</span><input name="memo" value="${esc(t.memo)}" autocomplete="off"></label>
    ${opts.schedule ? scheduleFields(opts.schedule) : `
      <label class="check"><input type="checkbox" name="cleared" ${t.cleared ? 'checked' : ''}> Cleared (on statement)</label>
      ${opts.isNew ? `<label class="check"><input type="checkbox" name="repeat"> Repeat this</label>
        <div class="repeat-fields">${scheduleFields({ freq: 'monthly', auto: false })}</div>` : ''}`}
    <div class="buttons">
      ${opts.onDelete ? '<button type="button" class="danger" data-del>Delete</button>' : ''}
      <button class="primary" type="submit">Save</button>
    </div>
  </form>`;
}
function scheduleFields(s) {
  return `<label><span>How often</span><select name="freq">${Object.entries(FREQUENCIES).map(([k, v]) => `<option value="${k}" ${k === s.freq ? 'selected' : ''}>${v}</option>`).join('')}</select></label>
    ${s.next !== undefined ? `<label><span>Next due</span><input type="date" name="next" value="${esc(s.next || todayISO())}" required></label>` : ''}
    <label><span>End date</span><input type="date" name="end" value="${esc(s.end || '')}"></label>
    <label class="check"><input type="checkbox" name="auto" ${s.auto ? 'checked' : ''}> Enter automatically when due (e.g. direct debits)</label>`;
}

function wireTxnForm(wrap, t, { onSave, onDelete, isNew }) {
  const form = $('form', wrap);
  const touched = new Set();
  const setKind = (k) => {
    form.dataset.kind = k;
    $('.lab-acct', form).textContent = k === 'transfer' ? 'From' : 'Account';
  };
  $$('input[name=kind]', form).forEach((r) => r.addEventListener('change', () => setKind(r.value)));
  ['amount', 'category', 'to'].forEach((n) => form[n]?.addEventListener('input', () => touched.add(n)));
  form.payee.addEventListener('change', () => {
    const p = findPayee(store.ledger, form.payee.value);
    if (!p || !isNew) return;
    if (!touched.has('amount') && !form.amount.value) form.amount.value = (p.amount / 100).toFixed(2);
    const k = p.kind;
    $$('input[name=kind]', form).forEach((r) => { r.checked = r.value === k; });
    setKind(k);
    if (k === 'transfer' && p.to && !touched.has('to')) form.to.value = p.to;
    if (k !== 'transfer' && !touched.has('category')) form.category.value = p.category || '';
  });
  onNewCategory(form.category);
  if (form.repeat) {
    const rf = $('.repeat-fields', form);
    const sync = () => rf.classList.toggle('show', form.repeat.checked);
    form.repeat.addEventListener('change', sync); sync();
  }
  $('[data-del]', form)?.addEventListener('click', onDelete);
  form.addEventListener('submit', (e) => {
    e.preventDefault();
    const kind = form.querySelector('input[name=kind]:checked').value;
    const amt = parseMoney(form.amount.value);
    if (!amt) { alert('Enter an amount'); return; }
    const abs = Math.abs(amt);
    if (kind === 'transfer' && form.to.value === form.account.value) { alert('Choose two different accounts'); return; }
    const rec = {
      ...t,
      account: form.account.value,
      amount: kind === 'in' ? abs : -abs,
      to: kind === 'transfer' ? form.to.value : null,
      payee: form.payee.value.trim(),
      category: kind === 'transfer' ? null : form.category.value || null,
      memo: form.memo.value.trim(),
    };
    if (form.date) rec.date = form.date.value;
    if (form.cleared) rec.cleared = form.cleared.checked;
    const sched = form.freq ? {
      freq: form.freq.value, next: form.next?.value, end: form.end.value || null, auto: form.auto.checked,
      repeat: form.repeat ? form.repeat.checked : true,
    } : null;
    onSave(rec, sched);
    closeModal();
  });
  if (isNew) setTimeout(() => form.amount.focus(), 50);
}

actions.newTxn = (el) => openTxn(null, el.dataset.account);
actions.editTxn = (el) => openTxn(el.dataset.id);

function openTxn(id, accountId) {
  const L = store.ledger;
  const existing = id && L.transactions.find((t) => t.id === id);
  const firstAcct = L.accounts.find((a) => !a.closed);
  if (!existing && !firstAcct) { actions.newAccount(); return; }
  const t = existing ? { ...existing } : { id: uid('t'), date: todayISO(), account: accountId || firstAcct.id, amount: null, payee: '', category: null, memo: '', to: null, cleared: false };
  const wrap = modal(existing ? 'Edit transaction' : 'New transaction', txnForm(t, { isNew: !existing, onDelete: !!existing }));
  wireTxnForm(wrap, t, {
    isNew: !existing,
    onSave: (rec, sched) => {
      const ops = [{ type: 'upsertTxn', txn: rec }];
      if (!existing && sched?.repeat) {
        const day = +rec.date.slice(8, 10);
        const s = {
          id: uid('s'), template: { account: rec.account, amount: rec.amount, payee: rec.payee, category: rec.category, memo: rec.memo, to: rec.to },
          freq: sched.freq, anchor: day, next: addFrequency(rec.date, sched.freq, day), end: sched.end, auto: sched.auto,
        };
        ops.push({ type: 'upsertSchedule', schedule: s });
      }
      store.apply(...ops);
    },
    onDelete: () => { if (confirm('Delete this transaction?')) { store.apply({ type: 'deleteTxn', id: t.id }); closeModal(); } },
  });
}

// ---------------------------------------------------------------- accounts editor
actions.newAccount = () => openAccount(null);
actions.editAccount = (el) => openAccount(el.dataset.id);
function openAccount(id) {
  const a = (id && { ...accountById(store.ledger, id) }) || { id: uid('a'), name: '', type: 'current', opening: 0, closed: false };
  const wrap = modal(id ? 'Edit account' : 'New account', `<form class="form">
    <label><span>Name</span><input name="name" value="${esc(a.name)}" required autocomplete="off"></label>
    <label><span>Type</span><select name="type">${Object.entries(ACCOUNT_TYPES).map(([k, v]) => `<option value="${k}" ${k === a.type ? 'selected' : ''}>${v}</option>`).join('')}</select></label>
    <label><span>Opening balance £</span><input name="opening" inputmode="decimal" value="${(a.opening / 100).toFixed(2)}"></label>
    <p class="hint">Use a minus sign for money owed, e.g. a credit card balance.</p>
    ${id ? `<label class="check"><input type="checkbox" name="closed" ${a.closed ? 'checked' : ''}> Account closed (hide it)</label>` : ''}
    <div class="buttons">${id ? '<button type="button" class="danger" data-del>Delete</button>' : ''}<button class="primary">Save</button></div>
  </form>`);
  const form = $('form', wrap);
  if (!id) setTimeout(() => form.name.focus(), 50);
  $('[data-del]', form)?.addEventListener('click', () => {
    const used = store.ledger.transactions.some((t) => t.account === id || t.to === id) || store.ledger.schedules.some((s) => s.template.account === id || s.template.to === id);
    if (used) { alert('This account has transactions or scheduled payments. Tick “Account closed” to hide it instead.'); return; }
    if (confirm(`Delete ${a.name}?`)) {
      store.apply({ type: 'deleteAccount', id });
      closeModal(); location.hash = '#/';
    }
  });
  form.addEventListener('submit', (e) => {
    e.preventDefault();
    store.apply({ type: 'upsertAccount', account: { ...a, name: form.name.value.trim(), type: form.type.value, opening: parseMoney(form.opening.value) || 0, closed: form.closed ? form.closed.checked : false } });
    closeModal();
    if (!id) location.hash = '#/acct/' + a.id;
  });
}

// ---------------------------------------------------------------- scheduled
function billsView() {
  const L = store.ledger;
  const today = todayISO();
  const active = L.schedules.filter((s) => s.next && !s.done).sort((a, b) => a.next.localeCompare(b.next));
  const ended = L.schedules.filter((s) => !s.next || s.done);
  const item = (s) => {
    const t = s.template;
    const due = s.next && s.next <= today;
    const where = t.to ? `${esc(accountById(L, t.account)?.name)} → ${esc(accountById(L, t.to)?.name)}` : esc(accountById(L, t.account)?.name);
    return `<li class="sched ${due ? 'due' : ''}">
      <a href="#" class="row" data-act="editSchedule" data-id="${s.id}">
        <span class="p"><b>${esc(t.payee || (t.to ? 'Transfer' : '—'))}</b><small>${where} · ${FREQUENCIES[s.freq]}${s.auto ? ' · auto' : ''}</small></span>
        <span class="a"><b class="${t.amount < 0 && !t.to ? 'neg' : 'pos'}">${fmt(t.to ? -t.amount : t.amount)}</b><small>${s.next ? (due ? 'Due ' : '') + fmtDate(s.next) : 'Ended'}</small></span>
      </a>
      ${due ? `<div class="sched-btns"><button data-act="skipSchedule" data-id="${s.id}">Skip</button><button class="primary" data-act="enterSchedule" data-id="${s.id}">Enter</button></div>` : ''}
    </li>`;
  };
  return `<header><h1>Scheduled</h1><button class="icon" data-act="newSchedule" aria-label="New scheduled payment">＋</button></header>
    ${active.length ? `<ul class="list">${active.map(item).join('')}</ul>` : `<div class="empty"><p>No scheduled payments. Add standing orders, direct debits and regular transfers here.</p><button class="primary" data-act="newSchedule">Add one</button></div>`}
    ${ended.length ? `<details><summary>Ended (${ended.length})</summary><ul class="list">${ended.map(item).join('')}</ul></details>` : ''}`;
}
actions.enterSchedule = (el) => {
  const s = store.ledger.schedules.find((x) => x.id === el.dataset.id);
  // Let the user check/adjust the amount before entering (bills vary).
  const t = scheduleTxn(s, s.next);
  const wrap = modal('Enter scheduled payment', txnForm(t, {}));
  wireTxnForm(wrap, t, {
    onSave: (rec) => store.apply({ type: 'enterSchedule', scheduleId: s.id, dueDate: s.next, txn: rec }),
  });
};
actions.skipSchedule = (el) => {
  const s = store.ledger.schedules.find((x) => x.id === el.dataset.id);
  if (confirm(`Skip the ${fmtDate(s.next)} payment?`)) store.apply({ type: 'enterSchedule', scheduleId: s.id, dueDate: s.next, skip: true });
};
actions.newSchedule = () => openSchedule(null);
actions.editSchedule = (el) => openSchedule(el.dataset.id);
function openSchedule(id) {
  const L = store.ledger;
  const first = L.accounts.find((a) => !a.closed);
  if (!first) { actions.newAccount(); return; }
  const s = id ? JSON.parse(JSON.stringify(L.schedules.find((x) => x.id === id)))
    : { id: uid('s'), template: { account: first.id, amount: null, payee: '', category: null, memo: '', to: null }, freq: 'monthly', next: todayISO(), end: null, auto: false };
  const t = { id: 'tmp', ...s.template };
  const wrap = modal(id ? 'Edit scheduled payment' : 'New scheduled payment', txnForm(t, { schedule: s, isNew: !id, onDelete: !!id }));
  wireTxnForm(wrap, t, {
    isNew: !id,
    onSave: (rec, sched) => {
      const { id: _x, date: _d, cleared: _c, ...template } = rec;
      store.apply({ type: 'upsertSchedule', schedule: { ...s, template, freq: sched.freq, next: sched.next, anchor: +sched.next.slice(8, 10), end: sched.end, auto: sched.auto, done: false } });
      setTimeout(runAutoEntries, 0);
    },
    onDelete: () => { if (confirm('Delete this scheduled payment? Transactions already entered stay.')) { store.apply({ type: 'deleteSchedule', id: s.id }); closeModal(); } },
  });
}

// ---------------------------------------------------------------- more
function moreView() {
  const acct = ctx.auth?.account();
  return `<header><h1>More</h1></header>
    <ul class="list">
      <li><a class="row" href="#" data-act="newAccount"><span>Add an account</span><span>›</span></a></li>
      <li><a class="row" href="#/categories"><span>Categories</span><span>${store.ledger.categories.length} ›</span></a></li>
      <li><a class="row" href="#/import"><span>Import from Excel</span><span>›</span></a></li>
      <li><a class="row" href="#" data-act="export"><span>Export to Excel</span><span>›</span></a></li>
      <li><a class="row" href="#" data-act="reload"><span>Reload from OneDrive</span><span>↻</span></a></li>
    </ul>
    <section class="card about">
      <p><b>Where your data lives</b><br>Your ledger is the file <i>ledger.json</i> in OneDrive, in <i>Apps › ${esc(ctx.appFolderName)}</i>. Exports go in the same folder. The app can't see any of your other OneDrive files, and it keeps nothing on this device apart from your sign-in.</p>
      <p>OneDrive keeps version history for the file, so an earlier copy can be restored from OneDrive.com if needed.</p>
    </section>
    ${acct ? `<p class="center small">Signed in as ${esc(acct.username || acct.name)}</p><button class="wide" data-act="signOut">Sign out</button>` : ''}`;
}
actions.signOut = () => ctx.auth.signOut();
actions.reload = async () => {
  if (store.pending.length) { toast('Still saving, try again in a moment'); return; }
  await store.load(); runAutoEntries(); toast('Reloaded');
};

async function loadExcelJS() {
  if (window.ExcelJS) return window.ExcelJS;
  await new Promise((res, rej) => { const s = document.createElement('script'); s.src = 'vendor/exceljs.min.js'; s.onload = res; s.onerror = () => rej(new Error('Couldn’t load the Excel library')); document.head.appendChild(s); });
  return window.ExcelJS;
}

actions.export = async () => {
  toast('Building workbook…');
  try {
    const ExcelJS = await loadExcelJS();
    const wb = buildExport(ExcelJS, store.ledger, todayISO());
    const buf = await wb.xlsx.writeBuffer();
    const blob = new Blob([buf], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' });
    const name = 'Finances export.xlsx';
    const item = await store.storage.upload(name, blob);
    const wrap = modal('Exported', `<div class="form">
      <p>Saved <b>${name}</b> to OneDrive in <i>Apps › ${esc(ctx.appFolderName)}</i>. It's replaced each time you export.</p>
      ${item.webUrl ? `<a class="btn primary" href="${esc(item.webUrl)}" target="_blank" rel="noopener">Open in OneDrive</a>` : ''}
      <button class="btn" data-dl>Also save a copy to this device</button>
    </div>`);
    $('[data-dl]', wrap).addEventListener('click', () => {
      const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = name; a.click();
      setTimeout(() => URL.revokeObjectURL(a.href), 5000);
    });
  } catch (e) { alert('Export failed: ' + e.message); }
};

// ---------------------------------------------------------------- categories
function categoriesView() {
  const L = store.ledger;
  const counts = {};
  for (const t of L.transactions) if (t.category) counts[t.category] = (counts[t.category] || 0) + 1;
  return `<header><a href="#/more" class="back">‹ More</a><button class="icon" data-act="newCat" aria-label="New category">＋</button></header>
    <h1 class="pad">Categories</h1>
    <ul class="list">${L.categories.map((c) => `<li><a href="#" class="row" data-act="editCat" data-id="${c.id}"><span>${esc(c.name)}</span><span class="small">${counts[c.id] || 0}</span></a></li>`).join('') || '<li class="empty">None yet</li>'}</ul>`;
}
actions.newCat = () => { const n = prompt('Category name'); if (n?.trim()) store.apply({ type: 'upsertCategory', category: { id: uid('c'), name: n.trim() } }); };
actions.editCat = (el) => {
  const c = store.ledger.categories.find((x) => x.id === el.dataset.id);
  const wrap = modal('Category', `<form class="form"><label><span>Name</span><input name="name" value="${esc(c.name)}"></label>
    <div class="buttons"><button type="button" class="danger" data-del>Delete</button><button class="primary">Save</button></div></form>`);
  const form = $('form', wrap);
  form.addEventListener('submit', (e) => { e.preventDefault(); store.apply({ type: 'upsertCategory', category: { ...c, name: form.name.value.trim() || c.name } }); closeModal(); });
  $('[data-del]', form).addEventListener('click', () => { if (confirm(`Delete “${c.name}”? Transactions using it become uncategorised.`)) { store.apply({ type: 'deleteCategory', id: c.id }); closeModal(); } });
};

// ---------------------------------------------------------------- import wizard
function importView() {
  const back = '<header><a href="#/more" class="back">‹ More</a></header><h1 class="pad">Import from Excel</h1>';
  if (!importState) {
    return `${back}<section class="card"><p>Choose your existing workbook (.xlsx). On iPhone or iPad, tap <b>Browse</b> and pick it from OneDrive. The file is read on this device and only the transactions you import are saved to the app's OneDrive folder.</p>
      <input type="file" accept=".xlsx,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" data-act="importFile"></section>`;
  }
  if (importState.step === 'pairs') return back + pairsStep();
  return back + `<p class="pad small">Each tab becomes an account. Check the columns. Untick tabs you don't want.</p>
    ${importState.sheets.map((s, i) => sheetCard(s, i)).join('')}
    <div class="buttons pad"><button data-act="importCancel">Cancel</button><button class="primary" data-act="importNext">Next: find transfers</button></div>`;
}
actions.importFile = async (el) => {
  const f = el.files[0];
  if (!f) return;
  toast('Reading workbook…');
  try {
    const ExcelJS = await loadExcelJS();
    const sheets = await readWorkbook(ExcelJS, await f.arrayBuffer());
    importState = {
      step: 'map',
      sheets: sheets.filter((s) => s.rows.length).map((s) => {
        const m = guessMapping(s.rows);
        const existing = store.ledger.accounts.some((a) => a.name.toLowerCase() === s.name.toLowerCase());
        return {
          name: s.name, rows: s.rows, map: m, include: m.date >= 0 && !existing, existing,
          meta: { name: s.name, type: guessType(s.name), openingFromBalance: m.balance >= 0, opening: 0 },
        };
      }),
    };
    render();
  } catch (e) { alert('Couldn’t read that file: ' + e.message); }
};
function guessType(n) {
  if (/isa/i.test(n)) return 'isa';
  if (/sav/i.test(n)) return 'savings';
  if (/credit|card|amex|visa|mastercard/i.test(n)) return 'credit';
  if (/mortgage|loan/i.test(n)) return 'loan';
  if (/pension|sipp/i.test(n)) return 'pension';
  if (/invest|shares|stocks/i.test(n)) return 'investment';
  if (/cash|wallet/i.test(n)) return 'cash';
  return 'current';
}
const FIELDS = [['date', 'Date *'], ['payee', 'Payee / description'], ['amount', 'Amount (one column, +/-)'], ['out', 'Paid out'], ['in', 'Paid in'], ['balance', 'Balance'], ['category', 'Category'], ['memo', 'Memo / notes']];
function previewFor(s) {
  return buildAccountImport(s.rows, s.map, { ...s.meta, id: 'preview' }, (n) => n);
}
function sheetCard(s, i) {
  const labels = headerLabels(s.rows, s.map.headerRow);
  const p = s.include ? previewFor(s) : null;
  const sel = (f) => `<select data-act="mapCol" data-i="${i}" data-f="${f}"><option value="-1">—</option>${labels.map((l, c) => `<option value="${c}" ${s.map[f] === c ? 'selected' : ''}>${esc(l)}</option>`).join('')}</select>`;
  return `<section class="card sheet-card ${s.include ? '' : 'off'}">
    <label class="check"><input type="checkbox" data-act="mapInclude" data-i="${i}" ${s.include ? 'checked' : ''}> <b>Tab “${esc(s.name)}”</b></label>
    ${s.existing ? '<p class="warn">An account with this name already exists. Importing would add a second one.</p>' : ''}
    ${s.include ? `
    <div class="grid">
      <label><span>Account name</span><input data-act="mapMeta" data-i="${i}" data-f="name" value="${esc(s.meta.name)}"></label>
      <label><span>Type</span><select data-act="mapMeta" data-i="${i}" data-f="type">${Object.entries(ACCOUNT_TYPES).map(([k, v]) => `<option value="${k}" ${k === s.meta.type ? 'selected' : ''}>${v}</option>`).join('')}</select></label>
      <label><span>Header row</span><input type="number" min="1" data-act="mapHeader" data-i="${i}" value="${s.map.headerRow + 1}"></label>
      ${FIELDS.map(([f, l]) => `<label><span>${l}</span>${sel(f)}</label>`).join('')}
    </div>
    <label class="check"><input type="checkbox" data-act="mapFlip" data-i="${i}" ${s.map.flip ? 'checked' : ''}> Flip signs (if spending shows as positive)</label>
    ${s.map.balance >= 0 ? `<label class="check"><input type="checkbox" data-act="mapOpenBal" data-i="${i}" ${s.meta.openingFromBalance ? 'checked' : ''}> Work out the opening balance from the Balance column</label>` : ''}
    ${!(s.map.balance >= 0 && s.meta.openingFromBalance) ? `<label><span>Opening balance £</span><input inputmode="decimal" data-act="mapOpening" data-i="${i}" value="${(s.meta.opening / 100).toFixed(2)}"></label>` : ''}
    ${p ? previewHTML(p) : ''}` : ''}
  </section>`;
}
function previewHTML(p) {
  const chk = p.finalBalanceCheck;
  const ok = chk && chk.sheet === chk.calculated;
  return `<div class="preview">
    <p><b>${p.transactions.length}</b> transactions${p.skipped ? `, ${p.skipped} rows skipped (no date or amount)` : ''}. Opening balance ${fmt(p.account.opening)}.</p>
    ${chk ? `<p class="${ok ? 'ok' : 'warn'}">${ok ? '✓ Closing balance matches the sheet' : `Closing balance ${fmt(chk.calculated)} doesn't match the sheet's ${fmt(chk.sheet)}. Check the columns or the Flip signs option.`} </p>` : ''}
    <table>${p.transactions.slice(-4).map((t) => `<tr><td>${fmtDate(t.date)}</td><td>${esc(t.payee)}</td><td class="${t.amount < 0 ? 'neg' : 'pos'}">${fmt(t.amount)}</td></tr>`).join('')}</table>
  </div>`;
}
const sIdx = (el) => importState.sheets[+el.dataset.i];
actions.mapInclude = (el) => { sIdx(el).include = el.checked; render(); };
actions.mapCol = (el) => {
  const s = sIdx(el); s.map[el.dataset.f] = +el.value;
  if (el.dataset.f === 'amount' && +el.value >= 0) { s.map.out = -1; s.map.in = -1; }
  if ((el.dataset.f === 'out' || el.dataset.f === 'in') && +el.value >= 0) s.map.amount = -1;
  render();
};
actions.mapHeader = (el) => {
  const s = sIdx(el); const r = Math.max(0, (+el.value || 1) - 1);
  clearTimeout(actions._ht);
  actions._ht = setTimeout(() => { s.map = { ...guessMappingAt(s.rows, r), flip: s.map.flip }; render(); }, 600);
};
function guessMappingAt(rows, r) { const m = guessMapping([rows[r] || []]); return { ...m, headerRow: r }; }
actions.mapMeta = (el) => { sIdx(el).meta[el.dataset.f] = el.value; if (el.tagName === 'SELECT') render(); };
actions.mapFlip = (el) => { sIdx(el).map.flip = el.checked; render(); };
actions.mapOpenBal = (el) => { sIdx(el).meta.openingFromBalance = el.checked; render(); };
actions.mapOpening = (el) => { sIdx(el).meta.opening = parseMoney(el.value) || 0; clearTimeout(actions._ot); actions._ot = setTimeout(render, 800); };
actions.importCancel = () => { importState = null; location.hash = '#/more'; render(); };

actions.importNext = () => {
  const chosen = importState.sheets.filter((s) => s.include);
  if (!chosen.length) { alert('Tick at least one tab'); return; }
  for (const s of chosen) if (s.map.date < 0 || (s.map.amount < 0 && s.map.out < 0 && s.map.in < 0)) { alert(`Tab “${s.name}” needs a Date column and an amount column`); return; }
  const L = store.ledger;
  const newCats = [];
  const lookup = (name) => {
    const ex = L.categories.find((c) => c.name.toLowerCase() === name.toLowerCase()) || newCats.find((c) => c.name.toLowerCase() === name.toLowerCase());
    if (ex) return ex.id;
    const c = { id: uid('c'), name }; newCats.push(c); return c.id;
  };
  const accounts = [], txns = [];
  for (const s of chosen) {
    const r = buildAccountImport(s.rows, s.map, { ...s.meta, name: s.meta.name.trim() || s.name }, lookup);
    accounts.push(r.account); txns.push(...r.transactions);
  }
  const pairs = findTransferPairs(txns).map((p) => ({ ...p, use: p.likely }));
  importState.step = 'pairs';
  importState.result = { accounts, categories: newCats, txns, pairs };
  render();
  window.scrollTo(0, 0);
};
function pairsStep() {
  const { accounts, txns, pairs } = importState.result;
  const name = (id) => esc(accounts.find((a) => a.id === id)?.name);
  return `<section class="card"><p>Your tabs hold <b>${txns.length}</b> transactions across <b>${accounts.length}</b> accounts.</p>
    ${pairs.length ? `<p>These look like the two halves of the same transfer. Ticked ones are merged into a single transfer, so they're no longer counted twice. Untick any that aren't transfers.</p>` : '<p>No matching transfers found between the tabs.</p>'}</section>
    ${pairs.length ? `<div class="pad"><button class="link" data-act="pairsAll" data-v="1">Tick all</button> · <button class="link" data-act="pairsAll" data-v="0">Untick all</button></div>
    <ul class="list">${pairs.map((p, i) => `<li><label class="row pair"><input type="checkbox" data-act="pairUse" data-i="${i}" ${p.use ? 'checked' : ''}>
      <span class="p"><b>${name(p.out.account)} → ${name(p.in.account)}</b><small>${fmtDate(p.out.date)}${p.gap ? ` / ${fmtDate(p.in.date)}` : ''} · ${esc(p.out.payee)}${p.in.payee ? ' / ' + esc(p.in.payee) : ''}</small></span>
      <span class="a"><b>${fmt(-p.out.amount)}</b></span></label></li>`).join('')}</ul>` : ''}
    <div class="buttons pad"><button data-act="importBack">Back</button><button class="primary" data-act="importGo">Import</button></div>`;
}
actions.pairUse = (el) => { importState.result.pairs[+el.dataset.i].use = el.checked; };
actions.pairsAll = (el) => { importState.result.pairs.forEach((p) => { p.use = el.dataset.v === '1'; }); render(); };
actions.importBack = () => { importState.step = 'map'; render(); };
actions.importGo = () => {
  const { accounts, categories, pairs } = importState.result;
  let txns = importState.result.txns;
  for (const p of pairs) if (p.use) txns = mergePair(txns, p);
  store.apply({ type: 'importBatch', accounts, categories, transactions: txns });
  importState = null;
  toast(`Imported ${txns.length} transactions`);
  location.hash = '#/';
};

// ---------------------------------------------------------------- toast
export function toast(msg) {
  let t = $('.toast');
  if (!t) { t = document.createElement('div'); t.className = 'toast'; document.body.appendChild(t); }
  t.textContent = msg; t.classList.add('show');
  clearTimeout(toast._t); toast._t = setTimeout(() => t.classList.remove('show'), 2500);
}

export { emptyLedger };
