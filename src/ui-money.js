// Day-to-day: reconcile, bank statement import with rules, upcoming payments.
import {
  uid, fmt, fmtDate, todayISO, parseMoney, accountById, currencyOf, balanceOf, categoryName, dueSchedules, received, FREQUENCIES,
} from './ledger.js';
import { guessMapping, headerLabels } from './excel.js';
import { parseCSV, parseOFX, csvLines, findDuplicate, applyRules, normPayee } from './bankimport.js';
import { upcoming, isLiquid } from './plan.js';

export function installMoney(api) {
  const { esc, $, $$, actions, views } = api;
  const L = () => api.L;

  // ---------------- reconcile
  api.accountActions.push((a) => (['current', 'savings', 'credit', 'cash', 'isa', 'loan'].includes(a.type) ? `<a class="link" href="#/reconcile/${a.id}">Reconcile</a>` : ''));
  const recState = {};
  views.reconcile = (id) => {
    const l = L(), a = accountById(l, id);
    if (!a) return '<p class="pad">Not found.</p>';
    const cur = currencyOf(l, id);
    const st = recState[id] ||= { date: todayISO(), balance: '', ticked: null };
    const start = a.reconciled ? a.reconciled.balance : a.opening || 0;
    const startDate = a.reconciled?.date || null;
    const rows = l.transactions.filter((t) => (t.account === id || t.to === id) && !t.rec?.[id] && t.date <= st.date)
      .map((t) => ({ t, amt: t.account === id ? t.amount : received(t) })).sort((x, y) => x.t.date.localeCompare(y.t.date));
    if (!st.ticked) st.ticked = new Set(rows.filter((r) => r.t.cleared).map((r) => r.t.id));
    const cleared = rows.filter((r) => st.ticked.has(r.t.id)).reduce((s, r) => s + r.amt, 0);
    const target = parseMoney(st.balance);
    const diff = target === null ? null : target - (start + cleared);
    return `<header><a href="#/acct/${id}" class="back">‹ ${esc(a.name)}</a><a class="link" href="#/help/reconcile">Help</a></header>
      <h1 class="pad">Reconcile</h1>
      <section class="card">
        <div class="grid"><label><span>Statement date</span><input type="date" value="${st.date}" data-act="recDate" data-id="${id}"></label>
          <label><span>Statement closing balance</span><input inputmode="decimal" value="${esc(st.balance)}" placeholder="0.00" data-act="recBal" data-id="${id}"></label></div>
        <div class="stat-row rec-stats"><div><span>${startDate ? `Reconciled to ${fmtDate(startDate)}` : 'Opening balance'}</span><b>${fmt(start, cur)}</b></div>
          <div><span>Ticked</span><b>${fmt(cleared, cur)}</b></div>
          <div><span>Difference</span><b class="${diff === 0 ? 'pos' : 'neg'}" id="recDiff">${diff === null ? '—' : fmt(diff, cur)}</b></div></div>
        <p class="foot">Tick each transaction that appears on the statement. When the difference is zero, tap Finish. Use a minus sign for an overdrawn or credit card balance.</p>
      </section>
      <ul class="list reg rec-list">${rows.map((r) => `<li><label class="row txn rec-row"><input type="checkbox" data-act="recTick" data-id="${id}" data-t="${r.t.id}" ${st.ticked.has(r.t.id) ? 'checked' : ''}>
        <span class="d">${fmtDate(r.t.date)}</span><span class="p"><b>${esc(r.t.payee || 'Transfer')}</b><small>${esc(categoryName(l, r.t.category) || (r.t.to ? 'Transfer' : ''))}</small></span>
        <span class="a"><b class="${r.amt < 0 ? 'neg' : 'pos'}">${fmt(r.amt, cur)}</b></span></label></li>`).join('') || '<li class="empty">Nothing left to reconcile up to this date.</li>'}</ul>
      <div class="buttons pad"><button data-act="recAll" data-id="${id}">Tick all</button><button class="primary" data-act="recFinish" data-id="${id}" ${diff === 0 ? '' : 'disabled'}>Finish</button></div>
      ${diff !== null && diff !== 0 ? `<p class="pad small">Can't find the difference? <a href="#" data-act="recAdjust" data-id="${id}">Add a ${fmt(diff, cur)} adjustment and finish</a>.</p>` : ''}`;
  };
  actions.recDate = (el) => { const s = recState[el.dataset.id]; s.date = el.value; s.ticked = null; api.render(); };
  actions.recBal = (el) => { recState[el.dataset.id].balance = el.value; clearTimeout(actions._rb); actions._rb = setTimeout(() => { api.render(); const i = $('[data-act=recBal]'); if (i) { i.focus(); i.setSelectionRange(i.value.length, i.value.length); } }, 600); };
  actions.recTick = (el) => { const s = recState[el.dataset.id]; el.checked ? s.ticked.add(el.dataset.t) : s.ticked.delete(el.dataset.t); api.render(); };
  actions.recAll = (el) => {
    const id = el.dataset.id, s = recState[id];
    for (const t of L().transactions) if ((t.account === id || t.to === id) && !t.rec?.[id] && t.date <= s.date) s.ticked.add(t.id);
    api.render();
  };
  const finish = (id, extra = []) => {
    const s = recState[id];
    const ids = [...s.ticked, ...extra.map((t) => t.id)];
    api.store.apply(...extra.map((t) => ({ type: 'upsertTxn', txn: t })), { type: 'reconcile', account: id, ids, date: s.date, balance: parseMoney(s.balance) });
    delete recState[id];
    api.toast('Reconciled'); location.hash = '#/acct/' + id;
  };
  actions.recFinish = (el) => finish(el.dataset.id);
  actions.recAdjust = (el) => {
    const id = el.dataset.id, s = recState[id], l = L(), a = accountById(l, id);
    const start = a.reconciled ? a.reconciled.balance : a.opening || 0;
    const cleared = l.transactions.filter((t) => s.ticked.has(t.id)).reduce((x, t) => x + (t.account === id ? t.amount : received(t)), 0);
    const diff = parseMoney(s.balance) - (start + cleared);
    if (!confirm(`Add an adjustment of ${fmt(diff)} dated ${fmtDate(s.date)} so the account matches the statement?`)) return;
    finish(id, [{ id: uid('t'), date: s.date, account: id, amount: diff, payee: 'Reconciliation adjustment', category: null, memo: 'Added when reconciling', to: null, cleared: true }]);
  };

  // ---------------- rules
  views.rules = () => {
    const l = L();
    return `<header><a href="#/more" class="back">‹ More</a><a class="link" href="#/help/bank-import">Help</a></header>
      <h1 class="pad">Rules</h1>
      <section class="card"><p class="small">When a statement line's description contains the words of a rule, the rule sets its category, or makes it a transfer to another account, and can tidy the payee name. Rules are checked in this order before the app falls back to payees it remembers.</p></section>
      <ul class="list">${l.rules.map((r) => `<li><a href="#" class="row" data-act="ruleEdit" data-id="${r.id}"><span class="p"><b>“${esc(r.text)}”</b><small>${r.to ? 'Transfer to ' + esc(accountById(l, r.to)?.name || '?') : esc(categoryName(l, r.category) || 'No category')}${r.rename ? ' · payee “' + esc(r.rename) + '”' : ''}</small></span><span>›</span></a></li>`).join('') || '<li class="empty">No rules yet</li>'}</ul>
      <button class="wide" data-act="ruleNew">＋ Add a rule</button>`;
  };
  function ruleForm(r, isNew, after) {
    const l = L();
    const wrap = api.modal(isNew ? 'New rule' : 'Edit rule', `<form class="form">
      <label><span>When the description contains</span><input name="text" required value="${esc(r.text || '')}" placeholder="e.g. TESCO"></label>
      <label><span>Then</span><select name="mode"><option value="cat" ${!r.to ? 'selected' : ''}>Set the category</option><option value="to" ${r.to ? 'selected' : ''}>Make it a transfer</option></select></label>
      <label class="r-cat"><span>Category</span><select name="category">${api.categoryOptions(r.category)}</select></label>
      <label class="r-to"><span>Transfer to or from</span><select name="to">${api.accountOptions(r.to)}</select></label>
      <label><span>Change the payee to (optional)</span><input name="rename" value="${esc(r.rename || '')}" placeholder="e.g. Tesco"></label>
      <div class="buttons">${isNew ? '' : '<button type="button" class="danger" data-del>Delete</button>'}<button class="primary">Save</button></div></form>`);
    const form = $('form', wrap);
    const sync = () => { $('.r-cat', form).hidden = form.mode.value !== 'cat'; $('.r-to', form).hidden = form.mode.value !== 'to'; };
    form.mode.addEventListener('change', sync); sync();
    api.onNewCategory(form.category);
    $('[data-del]', form)?.addEventListener('click', () => { api.store.apply({ type: 'deleteRule', id: r.id }); api.closeModal(); });
    form.addEventListener('submit', (e) => {
      e.preventDefault();
      const rule = { id: r.id, text: form.text.value.trim(), rename: form.rename.value.trim() || null, category: form.mode.value === 'cat' ? form.category.value || null : null, to: form.mode.value === 'to' ? form.to.value : null };
      api.store.apply({ type: 'upsertRule', rule });
      api.closeModal(); after?.(rule);
    });
  }
  actions.ruleNew = () => ruleForm({ id: uid('r') }, true);
  actions.ruleEdit = (el) => ruleForm({ ...L().rules.find((r) => r.id === el.dataset.id) }, false);

  // ---------------- bank statement import
  let bank = null;
  views.bank = () => {
    const l = L();
    const head = `<header><a href="#/more" class="back">‹ More</a><a class="link" href="#/help/bank-import">Help</a></header><h1 class="pad">Import a bank statement</h1>`;
    if (!bank) {
      return `${head}<section class="card">
        <p class="small">Download your statement from your bank's website as <b>CSV</b>, <b>OFX</b> or <b>QFX</b> (sometimes called Quicken or Money format), save it to OneDrive, and choose it here. Lines you've already entered are spotted and left out.</p>
        <label class="mode"><span>Into account</span><select name="acct" id="bankAcct">${l.accounts.filter((a) => !a.closed).map((a) => `<option value="${a.id}" ${sessionStorage.getItem('bankAcct') === a.id ? 'selected' : ''}>${esc(a.name)}</option>`).join('')}</select></label>
        <input type="file" accept=".csv,.ofx,.qfx,text/csv,text/plain" data-act="bankFile"></section>`;
    }
    if (bank.step === 'map') {
      const labels = headerLabels(bank.rows, bank.map.headerRow);
      const sel = (f) => `<select data-act="bankMap" data-f="${f}"><option value="-1">—</option>${labels.map((x, c) => `<option value="${c}" ${bank.map[f] === c ? 'selected' : ''}>${esc(x)}</option>`).join('')}</select>`;
      return `${head}<section class="card"><p class="small">Check which columns hold the date, description and amount.</p>
        <div class="grid">${[['date', 'Date'], ['payee', 'Description'], ['amount', 'Amount (+/-)'], ['out', 'Paid out'], ['in', 'Paid in'], ['memo', 'Reference']].map(([f, x]) => `<label><span>${x}</span>${sel(f)}</label>`).join('')}</div>
        <label class="check"><input type="checkbox" data-act="bankFlip" ${bank.map.flip ? 'checked' : ''}> Flip signs (if spending shows as positive)</label>
        <div class="buttons"><button data-act="bankCancel">Cancel</button><button class="primary" data-act="bankMapped">Next</button></div></section>`;
    }
    const a = accountById(l, bank.account), cur = currencyOf(l, a.id);
    const n = bank.lines.filter((x) => x.use).length;
    return `${head}<section class="card"><p><b>${bank.lines.length}</b> lines for <b>${esc(a.name)}</b>. ${bank.lines.filter((x) => x.dup).length} already in the app are unticked.</p>
        <p class="foot">Categories come from your rules, then from payees you've used before. Change any here, or tap “Rule” to remember the choice for next time.</p></section>
      <ul class="list bank-list">${bank.lines.map((x, i) => `<li class="bank-row ${x.dup ? 'dup' : ''}">
        <label class="bank-top"><input type="checkbox" data-act="bankUse" data-i="${i}" ${x.use ? 'checked' : ''}>
          <span class="d">${fmtDate(x.date)}</span><span class="p"><b>${esc(x.payee)}</b><small>${esc(x.raw)}${x.dup ? ' · already entered' : ''}${x.rule ? ' · rule' : ''}</small></span>
          <span class="a"><b class="${x.amount < 0 ? 'neg' : 'pos'}">${fmt(x.amount, cur)}</b></span></label>
        <div class="bank-cat">${x.to ? `<span class="small">Transfer ${x.amount < 0 ? 'to' : 'from'} ${esc(accountById(l, x.to)?.name || '?')}</span>` : `<select data-act="bankCat" data-i="${i}" aria-label="Category">${api.categoryOptions(x.category)}</select>`}
          <button class="link" data-act="bankRule" data-i="${i}">Rule</button></div></li>`).join('')}</ul>
      <div class="buttons pad"><button data-act="bankCancel">Cancel</button><button class="primary" data-act="bankGo">Import ${n} transaction${n === 1 ? '' : 's'}</button></div>`;
  };
  actions.bankFile = async (el) => {
    const f = el.files[0]; if (!f) return;
    const acct = $('#bankAcct').value; sessionStorage.setItem('bankAcct', acct);
    const text = await api.decodeFile(f);
    if (/<OFX>|OFXHEADER|<STMTTRN>/i.test(text)) {
      const o = parseOFX(text);
      if (!o.rows.length) { alert('No transactions found in that file.'); return; }
      bank = { account: acct, step: 'review' };
      prepare(o.rows);
    } else {
      const rows = parseCSV(text);
      if (rows.length < 2) { alert('No rows found in that file.'); return; }
      bank = { account: acct, rows, map: guessMapping(rows), step: 'map' };
    }
    api.render();
  };
  actions.bankMap = (el) => {
    bank.map[el.dataset.f] = +el.value;
    if (el.dataset.f === 'amount' && +el.value >= 0) { bank.map.out = -1; bank.map.in = -1; }
    if (['out', 'in'].includes(el.dataset.f) && +el.value >= 0) bank.map.amount = -1;
    api.render();
  };
  actions.bankFlip = (el) => { bank.map.flip = el.checked; };
  actions.bankMapped = () => {
    const lines = csvLines(bank.rows, bank.map);
    if (!lines.length) { alert('No lines with a date and an amount. Check the columns.'); return; }
    bank.step = 'review'; prepare(lines); api.render();
  };
  function prepare(lines) {
    const l = L(), used = new Set();
    bank.lines = lines.map((line) => {
      const dup = findDuplicate(l, bank.account, line, used);
      if (dup) used.add(dup.id);
      const r = applyRules(l, line);
      return { ...line, raw: [line.payee, line.memo].filter(Boolean).join(' · '), payee: r.payee || line.payee, category: r.category, to: r.to && r.to !== bank.account ? r.to : null, rule: !!r.rule, dup: !!dup, use: !dup };
    });
  }
  actions.bankUse = (el) => { bank.lines[+el.dataset.i].use = el.checked; const b = $('[data-act=bankGo]'); const n = bank.lines.filter((x) => x.use).length; if (b) b.textContent = `Import ${n} transaction${n === 1 ? '' : 's'}`; };
  actions.bankCat = (el) => {
    const x = bank.lines[+el.dataset.i];
    if (el.value === '__new') {
      const name = prompt('New category name (use “Group: Name” to group them)');
      if (name?.trim()) {
        const ex = L().categories.find((c) => c.name.toLowerCase() === name.trim().toLowerCase());
        const c = ex || { id: uid('c'), name: name.trim() };
        if (!ex) api.store.apply({ type: 'upsertCategory', category: c });
        x.category = c.id;
      }
      api.render(); return;
    }
    x.category = el.value || null;
  };
  actions.bankRule = (el) => {
    const x = bank.lines[+el.dataset.i];
    const words = normPayee(x.payee).split(' ').slice(0, 2).join(' ') || x.payee;
    ruleForm({ id: uid('r'), text: words, category: x.category, rename: x.payee !== x.raw ? x.payee : '' }, true, (rule) => {
      for (const y of bank.lines) if (`${y.raw}`.toLowerCase().includes(rule.text.toLowerCase())) { y.category = rule.category; y.to = rule.to && rule.to !== bank.account ? rule.to : null; if (rule.rename) y.payee = rule.rename; y.rule = true; }
      api.render();
    });
  };
  actions.bankCancel = () => { bank = null; api.render(); };
  actions.bankGo = () => {
    const lines = bank.lines.filter((x) => x.use);
    if (!lines.length) { alert('Nothing ticked to import.'); return; }
    const txns = lines.map((x) => {
      const t = { id: uid('t'), date: x.date, account: bank.account, amount: x.amount, payee: x.payee, memo: x.memo || '', category: x.to ? null : x.category, to: null, cleared: true, fitid: x.fitid || undefined };
      if (x.to) { // transfer: store on the paying side
        if (x.amount < 0) { t.to = x.to; } else { t.account = x.to; t.to = bank.account; t.amount = -x.amount; }
      }
      return t;
    });
    api.store.apply({ type: 'importBatch', accounts: [], categories: [], transactions: txns });
    api.toast(`Imported ${txns.length} transactions`);
    const id = bank.account; bank = null;
    location.hash = '#/acct/' + id;
  };

  api.moreItems.push({ html: () => `<li><a class="row" href="#/bank"><span>Import a bank statement (CSV, OFX)</span><span>›</span></a></li>` });
  api.moreItems.push({ html: () => `<li><a class="row" href="#/rules"><span>Rules for categorising</span><span>${L().rules.length} ›</span></a></li>` });

  // ---------------- upcoming payments (Scheduled tab)
  api.upcomingView = () => {
    const l = L(), today = todayISO();
    const days = +(sessionStorage.getItem('upDays') || 30);
    const u = upcoming(l, today, days);
    const due = dueSchedules(l, today, 0).filter((s) => !s.auto);
    const groups = new Map();
    for (const r of u.rows) (groups.get(r.date) || groups.set(r.date, []).get(r.date)).push(r);
    const liquid = l.accounts.filter(isLiquid);
    return `<p class="pad small list-hint">Every payment due in the period, with the balance after it. Tap one to change its schedule.</p><div class="seg small up-days">${[30, 60, 90].map((d) => `<button class="${d === days ? 'on' : ''}" data-act="upDays" data-v="${d}">${d} days</button>`).join('')}</div>
      ${u.overdrawn.map((o) => `<div class="notice warn-notice"><b>${esc(o.account.name)} goes overdrawn on ${fmtDate(o.date)}</b><span>${fmt(o.balance, currencyOf(l, o.account.id))}</span></div>`).join('')}
      ${due.length ? `<div class="period-head"><h2>Due now</h2></div><ul class="list">${due.map((s) => `<li class="sched due"><div class="row"><span class="p"><b>${esc(s.template.payee || 'Transfer')}</b><small>Due ${fmtDate(s.next)} · ${esc(accountById(l, s.template.account)?.name || '')}</small></span><span class="a"><b>${fmt(s.template.to ? -s.template.amount : s.template.amount, currencyOf(l, s.template.account))}</b></span></div>
        <div class="sched-btns"><button data-act="skipSchedule" data-id="${s.id}">Skip</button><button class="primary" data-act="enterSchedule" data-id="${s.id}">Enter</button></div></li>`).join('')}</ul>` : ''}
      ${groups.size ? [...groups.entries()].map(([d, rows]) => `<div class="period-head"><h2>${fmtDate(d)}</h2><span>${dayName(d)}</span></div>
        <ul class="list">${rows.map((r) => { const t = r.txn; const a = accountById(l, t.account); const after = r.after[t.account];
          return `<li><a href="#" class="row" ${r.schedule ? `data-act="editSchedule" data-id="${r.schedule.id}"` : `data-act="editTxn" data-id="${t.id}"`}><span class="p"><b>${esc(t.payee || (t.to ? 'Transfer' : '—'))}${r.entered ? ' <i class="chip">entered</i>' : r.schedule?.auto ? ' <i class="chip">auto</i>' : ''}</b><small>${esc(a?.name || '')}${t.to ? ' → ' + esc(accountById(l, t.to)?.name || '') : ''}${r.schedule ? ' · ' + FREQUENCIES[r.schedule.freq] : ''}</small></span>
          <span class="a"><b class="${t.amount < 0 ? 'neg' : 'pos'}">${fmt(t.amount, currencyOf(l, t.account))}</b><small class="${after < 0 && a?.type !== 'credit' ? 'neg' : ''}">Then ${fmt(after, currencyOf(l, t.account))}</small></span></a></li>`; }).join('')}</ul>`).join('')
        : `<div class="empty"><p>Nothing scheduled in the next ${days} days.</p></div>`}
      ${liquid.length ? `<section class="card"><h2>Balances on ${fmtDate(u.to)}</h2><table class="tbl"><tbody>${liquid.map((a) => { let b = balanceOf(l, a.id, today); for (const r of u.rows) if (r.after[a.id] !== undefined) b = r.after[a.id]; return `<tr><td>${esc(a.name)}</td><td class="${b < 0 && a.type !== 'credit' ? 'neg' : ''}">${fmt(b, currencyOf(l, a.id))}</td></tr>`; }).join('')}</tbody></table></section>` : ''}`;
  };
  const dayName = (d) => new Date(Date.parse(d)).toLocaleDateString('en-GB', { weekday: 'long', timeZone: 'UTC' });
  actions.upDays = (el) => { sessionStorage.setItem('upDays', el.dataset.v); api.render(); };
  api.notices.push(() => {
    const u = upcoming(L(), todayISO(), 30);
    return u.overdrawn.map((o) => `<a class="notice" href="#/bills"><b>${esc(o.account.name)} is due to go overdrawn on ${fmtDate(o.date)}</b><span>Check</span></a>`).join('');
  });
}
