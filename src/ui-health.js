// Check-up screen: data health, regular payments to schedule, and category rules.
import { uid, fmt, fmtDate, todayISO, accountById, categoryName, currencyOf, FREQUENCIES } from './ledger.js';
import { checkup } from './health.js';

export function installHealth(api) {
  const { esc, $, actions } = api;
  const L = () => api.L;
  let memo = { k: '', r: null };
  const run = () => {
    const l = L(), k = `${api.store.lastChange}|${l.transactions.length}|${l.schedules.length}|${l.rules.length}|${(l.dismissed || []).length}|${todayISO()}`;
    if (memo.k !== k) memo = { k, r: checkup(l, todayISO()) };
    return memo.r;
  };
  const acc = (id) => esc(accountById(L(), id)?.name || '?');
  const money = (t) => fmt(Math.abs(t.amount), currencyOf(L(), t.account));
  const open = (id, label) => `<button class="link" data-act="editTxn" data-id="${id}">${label}</button>`;
  const dismissBtn = (key, label) => `<button data-act="hcDismiss" data-key="${esc(key)}">${label}</button>`;
  const SHOW = 12;
  const more = (n, what) => (n > SHOW ? `<p class="foot">And ${n - SHOW} more ${what}. Deal with these first and the rest will appear.</p>` : '');

  api.notices.push(() => {
    const r = run();
    if (!r.problems && !r.suggestions) return '';
    const bits = [r.problems && `${r.problems} thing${r.problems === 1 ? '' : 's'} to look at`, r.suggestions && `${r.suggestions} suggestion${r.suggestions === 1 ? '' : 's'}`].filter(Boolean).join(', ');
    return `<a class="notice" href="#/health"><b>Check-up: ${bits}</b><span>Open</span></a>`;
  });
  api.healthCount = () => { const r = run(); return r.problems + r.suggestions; };

  api.views.health = () => {
    const l = L(), r = run();
    // each kind of issue is a section showing its count; the first one with anything in it starts open
    let firstOpen = true;
    const sec = (title, intro, items, body) => {
      if (!items) return '';
      const open = firstOpen; firstOpen = false;
      return `<details class="card hc" ${open ? 'open' : ''}><summary><h2>${title.replace(/ \(\d+\)$/, '')}</h2><i class="count">${items}</i></summary>${intro ? `<p class="small">${intro}</p>` : ''}${body}</details>`;
    };

    const xfers = sec('Transfers entered twice', 'Money leaves one of your accounts and the same amount arrives in another, but they were entered as two separate payments. Linking them makes one transfer, so it isn\'t counted as spending and income.', r.oneSided.length,
      `<ul class="hc-list">${r.oneSided.slice(0, SHOW).map((p) => `<li><b>${money(p.out)}</b> from ${acc(p.out.account)} to ${acc(p.in.account)}
        <small>${fmtDate(p.out.date)} “${esc(p.out.payee || '—')}” · ${fmtDate(p.in.date)} “${esc(p.in.payee || '—')}”</small>
        <div class="hc-btns"><button class="primary" data-act="hcLink" data-out="${p.out.id}" data-in="${p.in.id}">Link as one transfer</button>${dismissBtn(p.key, 'Not a transfer')}</div></li>`).join('')}</ul>${more(r.oneSided.length, 'pairs')}`);

    const dups = sec('Entered twice', 'The same payee and amount in the same account, a day apart at most. Delete one, or tell the app they are both real.', r.duplicates.length,
      `<ul class="hc-list">${r.duplicates.slice(0, SHOW).map((d) => `<li><b>${esc(d.a.payee || '—')}</b> ${money(d.a)} in ${acc(d.a.account)}
        <small>${fmtDate(d.a.date)}${d.b.date !== d.a.date ? ' and ' + fmtDate(d.b.date) : ', twice'} · ${open(d.a.id, 'Open first')} · ${open(d.b.id, 'Open second')}</small>
        <div class="hc-btns"><button class="primary" data-act="hcDelDup" data-id="${d.b.id}">Delete one</button>${dismissBtn(d.key, 'Both are real')}</div></li>`).join('')}</ul>${more(r.duplicates.length, 'pairs')}`);

    const nUnc = r.uncategorised.reduce((s, g) => s + g.ids.length, 0);
    const unc = sec(`No category (${nUnc})`, 'These payments and receipts are left out of spending and income reports until they have a category. Choose one for each payee at once.', r.uncategorised.length,
      `<ul class="hc-list">${r.uncategorised.slice(0, SHOW).map((g, i) => `<li class="hc-row"><span><b>${esc(g.payee || 'No payee')}</b><small>${g.ids.length} transaction${g.ids.length === 1 ? '' : 's'} · latest ${fmtDate(g.last)}</small></span>
        <span class="hc-btns"><button class="link" data-act="hcSee" data-payee="${esc(g.payee)}">See them</button><button class="primary" data-act="hcCat" data-i="${i}">Choose category</button></span></li>`).join('')}</ul>${more(r.uncategorised.length, 'payees')}`);

    const broken = sec('Transfers to a missing account', 'These point at an account that has been deleted. Open each one to choose another account or a category.', r.broken.length,
      `<ul class="hc-list">${r.broken.slice(0, SHOW).map((t) => `<li class="hc-row"><span><b>${esc(t.payee || 'Transfer')}</b><small>${fmtDate(t.date)} · ${money(t)}</small></span>${open(t.id, 'Open')}</li>`).join('')}</ul>`);

    const recur = sec('Regular payments without a schedule', 'These come round regularly. Setting up a schedule puts them in Coming up and the forecast, and can enter them for you.', r.recurring.length,
      `<ul class="hc-list">${r.recurring.slice(0, SHOW).map((x, i) => `<li><b>${esc(x.last.payee || (x.last.to ? 'Transfer to ' + acc(x.last.to) : '—'))}</b> ${fmt(Math.abs(x.amount), currencyOf(l, x.last.account))}${x.fixed ? '' : ' <i class="chip">varies</i>'} ${FREQUENCIES[x.freq].toLowerCase()}
        <small>${x.last.to ? `${acc(x.last.account)} to ${acc(x.last.to)}` : acc(x.last.account)} · ${x.count} times, last on ${fmtDate(x.last.date)} · next would be ${fmtDate(x.next)}</small>
        <div class="hc-btns"><button class="primary" data-act="hcSchedule" data-i="${i}">Set up schedule</button>${dismissBtn(x.key, 'Not regular')}</div></li>`).join('')}</ul>`);

    const rules = sec('Categories to remember', 'Turning these into rules means bank statement imports get the category right first time.', r.rules.length,
      `<ul class="hc-list">${r.rules.slice(0, SHOW).map((x, i) => {
        const cat = esc(categoryName(l, x.category));
        const text = x.kind === 'learned'
          ? `You've changed <b>${esc(x.payee)}</b> to <b>${cat}</b> ${x.times} times.`
          : `<b>${esc(x.payee)}</b>: ${x.total - x.others.length} of ${x.total} are <b>${cat}</b>; ${x.others.length} ${x.others.length === 1 ? 'is' : 'are'} ${x.oddCats.map((c) => esc(categoryName(l, c) || 'other')).join(', ')}.`;
        const also = x.others.length ? `<label class="check small"><input type="checkbox" data-also="${i}" ${x.kind === 'mixed' ? 'checked' : ''}> Also change the ${x.others.length} other${x.others.length === 1 ? '' : 's'} to ${cat}</label>` : '';
        return `<li>${text}${also}<div class="hc-btns"><button class="primary" data-act="hcRule" data-i="${i}">Always use ${cat}</button>${dismissBtn(x.key, x.kind === 'learned' ? 'No thanks' : 'Leave as they are')}</div></li>`;
      }).join('')}</ul>`);

    const rec = sec('Not checked against a statement lately', 'Reconciling every month or two catches missing or mistyped entries early.', r.reconcile.length,
      `<ul class="hc-list">${r.reconcile.map((x) => `<li class="hc-row"><span><b>${esc(x.account.name)}</b><small>${x.last ? 'Last checked ' + fmtDate(x.last) : 'Never checked'}</small></span>
        <span class="hc-btns"><a class="btn primary" href="#/reconcile/${x.account.id}">Reconcile</a>${dismissBtn(x.key, 'Not now')}</span></li>`).join('')}</ul>`);

    const all = r.problems + r.suggestions + r.reconcile.length;
    const hidden = (l.dismissed || []).length;
    return `<header><a href="#/more" class="back">‹ More</a><a class="link" href="#/help/checkup">Help</a></header>
      <h1 class="pad">Check-up</h1>
      ${api.fileStatusLine ? api.fileStatusLine() : ''}
      ${all ? '' : '<section class="card empty-ok"><p><b>All clear.</b> Nothing needs a look.</p></section>'}
      ${xfers}${dups}${unc}${broken}${recur}${rules}${rec}
      ${hidden ? `<p class="foot pad">${hidden} item${hidden === 1 ? '' : 's'} you marked as fine ${hidden === 1 ? 'is' : 'are'} hidden. <button class="link" data-act="hcReset">Show ${hidden === 1 ? 'it' : 'them'} again</button></p>` : ''}`;
  };

  actions.hcDismiss = (el) => { api.store.apply({ type: 'dismiss', key: el.dataset.key }); api.toast('Hidden'); };
  actions.hcReset = () => { if (confirm('Show everything you marked as fine again?')) api.store.apply(...(L().dismissed || []).map((key) => ({ type: 'undismiss', key }))); };
  actions.hcLink = (el) => {
    const l = L(), o = l.transactions.find((t) => t.id === el.dataset.out), i = l.transactions.find((t) => t.id === el.dataset.in);
    if (!o || !i) return;
    api.store.apply({ type: 'bulkPatch', patches: [{ id: o.id, to: i.account, category: null, memo: o.memo || i.memo || '', cleared: o.cleared || i.cleared }] }, { type: 'bulkDelete', ids: [i.id] });
    api.toast('Linked as one transfer');
  };
  actions.hcDelDup = (el) => { api.store.apply({ type: 'bulkDelete', ids: [el.dataset.id] }); api.toast('Deleted. Tap Undo if that was wrong.'); };
  actions.hcSee = (el) => { api.saveSearch({ preset: 'any', kind: 'all', text: el.dataset.payee }); location.hash = '#/search'; };
  actions.hcCat = (el) => {
    const g = run().uncategorised[+el.dataset.i]; if (!g) return;
    const wrap = api.modal('Choose a category', `<form class="form">
      <p><b>${esc(g.payee || 'No payee')}</b>: ${g.ids.length} transaction${g.ids.length === 1 ? '' : 's'}</p>
      <label><span>Category</span><select name="category" required>${api.categoryOptions(null)}</select></label>
      ${g.payee ? `<label class="check"><input type="checkbox" name="remember" checked> Use this category for ${esc(g.payee)} from now on</label>` : ''}
      <div class="buttons"><button class="primary">Save</button></div></form>`);
    const form = $('form', wrap);
    api.onNewCategory(form.category);
    form.addEventListener('submit', (e) => {
      e.preventDefault();
      const c = form.category.value; if (!c || c === '__new') return;
      const names = [...new Set(L().transactions.filter((t) => g.ids.includes(t.id)).map((t) => t.payee).filter(Boolean))];
      const ops = [{ type: 'bulkPatch', patches: g.ids.map((id) => ({ id, category: c })) }];
      if (form.remember?.checked) ops.push({ type: 'payeeCategory', names, category: c });
      api.store.apply(...ops); api.closeModal(); api.toast('Done');
    });
  };
  actions.hcSchedule = (el) => {
    const x = run().recurring[+el.dataset.i]; if (!x) return;
    api.openSchedule(null, { template: x.template, freq: x.freq, anchor: x.anchor, next: x.next, auto: false });
  };
  actions.hcRule = (el) => {
    const x = run().rules[+el.dataset.i]; if (!x) return;
    const also = $(`[data-also="${el.dataset.i}"]`)?.checked;
    const ops = [{ type: 'upsertRule', rule: { id: uid('r'), text: x.payee, category: x.category, to: null, rename: '' } }, { type: 'payeeCategory', names: [x.payee], category: x.category }];
    if (also && x.others.length) ops.push({ type: 'bulkPatch', patches: x.others.map((id) => ({ id, category: x.category })) });
    if (x.kind === 'learned') ops.push({ type: 'forgetLearn', key: x.pk });
    else ops.push({ type: 'dismiss', key: x.key });
    api.store.apply(...ops);
    api.toast(`Rule added: ${x.payee} → ${categoryName(L(), x.category)}`);
  };
}
