// Day-to-day: reconcile, bank statement import with rules, upcoming payments.
import {
  uid, fmt, fmtDate, todayISO, parseMoney, accountById, currencyOf, balanceOf, categoryName, dueSchedules, received, FREQUENCIES,
} from './ledger.js';
import { guessMapping, headerLabels } from './excel.js';
import { parseCSV, parseOFX, csvLines, findDuplicate, applyRules, normPayee, similarIndex, payeeWords, cardSignsBackwards } from './bankimport.js';
import { upcoming, isLiquid } from './plan.js';
import { parseStatementText, parseReceipt, parseCardSummary, PAGE_BREAK } from './statement.js';

export function installMoney(api) {
  const { esc, $, $$, actions, views } = api;
  const L = () => api.L;

  // ---------------- reconcile
  api.accountActions.push((a) => (['current', 'savings', 'credit', 'cash', 'isa', 'loan'].includes(a.type) ? `<a class="link" href="#/reconcile/${a.id}">Reconcile</a>` : ''));
  // ---------- a credit card's entries the wrong way round: turn them round in one go
  const cardOwn = (l, id) => l.transactions.filter((t) => t.account === id && !t.to && !t.inv);
  const cardBackwards = (l, a) => a.type === 'credit' && !a.closed && !a.signsChecked && cardSignsBackwards(cardOwn(l, a.id).slice(-60));
  api.accountPanels.push((a) => (cardBackwards(L(), a) ? `<section class="card panel slim"><p class="small"><b>Spending on this card shows as money in.</b> On a credit card, spending should be money out and payments to the card money in. <button class="link" data-act="cardTurn" data-id="${a.id}">Turn them round</button> · <button class="link" data-act="cardTurnNo" data-id="${a.id}">It's right</button></p></section>` : ''));
  api.notices.push(() => { const l = L(), bad = l.accounts.filter((a) => cardBackwards(l, a)); return bad.length ? `<a class="notice" href="#/acct/${bad[0].id}"><b>${esc(bad[0].name)}: spending shows as money in</b><span>Turn round</span></a>` : ''; });
  actions.cardTurnNo = (el) => { const a = accountById(L(), el.dataset.id); api.store.apply({ type: 'upsertAccount', account: { ...a, signsChecked: true } }); };
  actions.cardTurn = (el) => {
    const l = L(), a = accountById(l, el.dataset.id), own = cardOwn(l, a.id);
    const wrap = api.modal('Turn round money in and out', `<form class="form"><p class="small">${own.length} entr${own.length === 1 ? 'y' : 'ies'} on ${esc(a.name)} will be turned round: spending becomes money out, and payments and refunds money in. Transfers from your other accounts (such as card payments from your current account) are already the right way and aren't changed.</p>
      ${a.opening ? `<label class="check"><input type="checkbox" name="opening" ${a.opening > 0 ? 'checked' : ''}> Also turn round the opening balance (${fmt(a.opening)}): a balance you owe should be negative</label>` : ''}
      <p class="foot">You can undo this straight afterwards.</p>
      <div class="buttons"><button class="primary">Turn ${own.length} round</button></div></form>`);
    const form = $('form', wrap);
    form.addEventListener('submit', (e) => {
      e.preventDefault();
      const patches = own.map((t) => ({ id: t.id, amount: -t.amount, ...(t.splits?.length ? { splits: t.splits.map((p) => ({ ...p, amount: -p.amount })) } : {}) }));
      const ops = [{ type: 'bulkPatch', patches }];
      ops.push({ type: 'upsertAccount', account: { ...a, signsChecked: true, ...(form.opening?.checked ? { opening: -a.opening } : {}) } });
      api.store.apply(...ops);
      api.closeModal(); api.toast(`${patches.length} entr${patches.length === 1 ? 'y' : 'ies'} turned round`);
    });
  };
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
    // a long history is shown as its most recent 200 lines, with the older ones grouped in one line
    const SHOW = 200;
    const older = rows.length > SHOW ? rows.slice(0, rows.length - SHOW) : [];
    const shown = rows.slice(older.length);
    const olderTicked = older.filter((r) => st.ticked.has(r.t.id)).length;
    st.rows = rows; st.start = start; st.cur = cur;
    const bulk = rows.length > 300 ? `<section class="card slim"><p><b>${rows.length.toLocaleString()} transactions</b> haven't been reconciled${startDate ? ` since ${fmtDate(startDate)}` : ''}. If you trust your records up to a date, you can mark everything up to it as reconciled in one go, then reconcile normally from there.</p>
      <div class="rec-bulk"><input type="date" id="recUpTo" value="${rows[Math.max(0, rows.length - 60)].t.date}"><button data-act="recUpTo" data-id="${id}">Mark as reconciled</button></div></section>` : '';
    return `<header><a href="#/acct/${id}" class="back">‹ ${esc(a.name)}</a><a class="link" href="#/help/reconcile">Help</a></header>
      <h1 class="pad">Reconcile</h1>
      <section class="card">
        <div class="grid"><label><span>Statement date</span><input type="date" value="${st.date}" data-act="recDate" data-id="${id}"></label>
          <label><span>Statement closing balance</span><input inputmode="decimal" value="${esc(st.balance)}" placeholder="0.00" data-act="recBal" data-id="${id}"></label></div>
        <div class="stat-row rec-stats"><div><span>${startDate ? `Reconciled to ${fmtDate(startDate)}` : 'Opening balance'}</span><b>${fmt(start, cur)}</b></div>
          <div><span>Ticked</span><b id="recTicked">${fmt(cleared, cur)}</b></div>
          <div><span>Difference</span><b class="${diff === 0 ? 'pos' : 'neg'}" id="recDiff">${diff === null ? '—' : fmt(diff, cur)}</b></div></div>
        <p class="foot">Tick each transaction that appears on the statement. When the difference is zero, tap Finish. Use a minus sign for an overdrawn or credit card balance.</p>
      </section>
      ${bulk}
      <ul class="list reg rec-list">${older.length ? `<li><label class="row txn rec-row"><input type="checkbox" data-act="recOlder" data-id="${id}" ${olderTicked === older.length ? 'checked' : ''}>
        <span class="p"><b>${older.length.toLocaleString()} older transactions</b><small>${fmtDate(older[0].t.date)} to ${fmtDate(older[older.length - 1].t.date)} · ${olderTicked === older.length ? 'all ticked' : olderTicked ? `${olderTicked.toLocaleString()} ticked` : 'none ticked'}</small></span>
        <span class="a"><b>${fmt(older.reduce((s2, r) => s2 + r.amt, 0), cur)}</b></span></label></li>` : ''}${shown.map((r) => `<li><label class="row txn rec-row"><input type="checkbox" data-act="recTick" data-id="${id}" data-t="${r.t.id}" ${st.ticked.has(r.t.id) ? 'checked' : ''}>
        <span class="d">${fmtDate(r.t.date)}</span><span class="p"><b>${esc(r.t.payee || 'Transfer')}</b><small>${esc(categoryName(l, r.t.category) || (r.t.to ? 'Transfer' : ''))}</small></span>
        <span class="a"><b class="${r.amt < 0 ? 'neg' : 'pos'}">${fmt(r.amt, cur)}</b></span></label></li>`).join('') || '<li class="empty">Nothing left to reconcile up to this date.</li>'}</ul>
      <div class="buttons pad"><button data-act="recAll" data-id="${id}">Tick all</button><button class="primary" id="recFinishBtn" data-act="recFinish" data-id="${id}" ${diff === 0 ? '' : 'disabled'}>Finish</button></div>
      ${diff !== null && diff !== 0 ? `<p class="pad small">Can't find the difference? <a href="#" data-act="recAdjust" data-id="${id}">Add a ${fmt(diff, cur)} adjustment and finish</a>.</p>` : ''}`;
  };
  actions.recDate = (el) => { const s = recState[el.dataset.id]; s.date = el.value; s.ticked = null; api.render(); };
  actions.recBal = (el) => { recState[el.dataset.id].balance = el.value; clearTimeout(actions._rb); actions._rb = setTimeout(() => { api.render(); const i = $('[data-act=recBal]'); if (i) { i.focus(); i.setSelectionRange(i.value.length, i.value.length); } }, 600); };
  // ticking updates the totals in place, without redrawing a long list
  const recTotals = (id) => {
    const s = recState[id];
    const cleared = s.rows.filter((r) => s.ticked.has(r.t.id)).reduce((a, r) => a + r.amt, 0);
    const target = parseMoney(s.balance);
    const diff = target === null ? null : target - (s.start + cleared);
    const t = $('#recTicked'), d = $('#recDiff'), f = $('#recFinishBtn');
    if (t) t.textContent = fmt(cleared, s.cur);
    if (d) { d.textContent = diff === null ? '—' : fmt(diff, s.cur); d.className = diff === 0 ? 'pos' : 'neg'; }
    if (f) f.disabled = diff !== 0;
    if ((diff === 0) !== !!s.wasZero) { s.wasZero = diff === 0; api.render(); }
  };
  actions.recTick = (el) => { const s = recState[el.dataset.id]; el.checked ? s.ticked.add(el.dataset.t) : s.ticked.delete(el.dataset.t); recTotals(el.dataset.id); };
  actions.recOlder = (el) => {
    const s = recState[el.dataset.id];
    const older = s.rows.slice(0, Math.max(0, s.rows.length - 200));
    for (const r of older) el.checked ? s.ticked.add(r.t.id) : s.ticked.delete(r.t.id);
    api.render();
  };
  actions.recUpTo = (el) => {
    const id = el.dataset.id, s = recState[id], upTo = $('#recUpTo')?.value;
    if (!upTo) return;
    const pick = s.rows.filter((r) => r.t.date <= upTo);
    if (!pick.length) { api.toast('Nothing up to that date'); return; }
    const bal = s.start + pick.reduce((a, r) => a + r.amt, 0);
    if (!confirm(`Mark ${pick.length.toLocaleString()} transactions up to ${fmtDate(upTo)} as reconciled? The balance then will be ${fmt(bal, s.cur)}. You can't undo this except with Undo straight away.`)) return;
    api.store.apply({ type: 'reconcile', account: id, ids: pick.map((r) => r.t.id), date: upTo, balance: bal });
    delete recState[id]; api.toast('Reconciled up to ' + fmtDate(upTo));
  };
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
    if (ocr) return `${head}<section class="card ocr-progress"><p><b>${esc(ocr.label)}</b></p><div class="meter-track"><span class="meter-fill ok" style="width:${Math.round(ocr.pct * 100)}%"></span></div>
      <p class="foot">The text is read on this device. Nothing is sent anywhere.</p></section>`;
    if (!bank) {
      const how = sessionStorage.getItem('bankHow') || 'file';
      return `${head}<section class="card">
        <label class="mode"><span>Into account</span><select name="acct" id="bankAcct" data-act="bankAcctPick">${l.accounts.filter((a) => !a.closed).map((a) => `<option value="${a.id}" ${sessionStorage.getItem('bankAcct') === a.id ? 'selected' : ''}>${esc(a.name)}</option>`).join('')}</select></label>
        <div class="seg small bank-how">${[['file', 'Statement file'], ['image', 'Screenshot or scan'], ['paste', 'Paste text']].map(([k, t]) => `<button class="${how === k ? 'on' : ''}" data-act="bankHow" data-v="${k}">${t}</button>`).join('')}</div>
        ${how === 'file' ? `<p class="small">Download your statement from your bank's website as <b>CSV</b>, <b>OFX</b> or <b>QFX</b> (sometimes called Quicken or Money format), or a <b>PDF</b> statement, and choose it here. PDFs are read on this device.</p>
          <input type="file" accept=".csv,.ofx,.qfx,.pdf,text/csv,text/plain,application/pdf" data-act="bankFile">`
        : how === 'image' ? `<p class="small">Choose one or more screenshots of your banking app or website, photos of a paper statement, or a scanned page. On iPhone or iPad you can also take a photo. The text is read on this device; nothing is sent anywhere. If several screenshots overlap, lines that appear twice are only imported once.</p>
          <input type="file" accept="image/*" multiple data-act="bankImage">
          <p class="foot">Works best with a clear, straight image showing the date, description and amount on each line. The first time, it downloads about 7 MB of text-reading data.</p>`
        : `<p class="small">Paste lines copied from your bank's website, a PDF statement, or text picked out of a photo (on iPhone, press and hold the text in a screenshot to copy it).</p>
          <textarea id="bankPaste" rows="8" placeholder="21/12/2026  TESCO STORES  23.45  976.55"></textarea>
          <button class="primary" data-act="bankPasteGo">Read these lines</button>`}
        <p class="foot">You'll see every line before anything is imported. Lines already in the account, including ones entered as transfers from another account, are spotted and unticked, so nothing is imported twice.</p>
      </section>`;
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
    if (bank.editable) return ocrReview(head, a, cur, n);
    const nSched = bank.lines.filter((x) => x.sched).length, nPair = bank.lines.filter((x) => x.pairId).length, nRep = bank.lines.filter((x) => x.replaceId).length;
    return `${head}<section class="card"><p><b>${bank.lines.length}</b> lines for <b>${esc(a.name)}</b>. ${bank.lines.filter((x) => x.dup).length} already in the app are unticked.${nSched ? ` ${nSched} match${nSched === 1 ? 'es a' : ''} scheduled payment${nSched === 1 ? '' : 's'}.` : ''}${nPair ? ` ${nPair} look${nPair === 1 ? 's' : ''} like the other half of a transfer.` : ''}${nRep ? ` ${nRep} update${nRep === 1 ? 's an' : ''} automatic entr${nRep === 1 ? 'y' : 'ies'} with the real amount.` : ''}</p>
        ${bank.cardTurned ? `<p class="bill-ok small">Spending on this card was printed as money in, so it's been turned round: spending is money out, and payments to the card money in. <button class="link" data-act="bankKeepSigns">Keep it as printed</button></p>` : ''}
        ${bank.usedFormat ? `<p class="foot">Columns read using the format you set up for ${esc(bank.usedFormat)}. <button class="link" data-act="bankRemap">Change columns</button></p>` : ''}
        <p class="foot">Categories come from your rules, then from payees you've used before. Change any here, or tap “Rule” to remember the choice for next time.</p></section>
      <ul class="list bank-list">${bank.lines.map((x, i) => `<li class="bank-row ${x.dup ? 'dup' : ''}">
        <label class="bank-top"><input type="checkbox" data-act="bankUse" data-i="${i}" ${x.use ? 'checked' : ''}>
          <span class="d">${fmtDate(x.date)}</span><span class="p"><b>${esc(x.payee)}</b><small>${esc(x.raw)}${x.dup ? ' · already entered' : ''}${x.rule ? ' · rule' : ''}</small>${matchNote(x)}</span>
          <span class="a"><b class="${x.amount < 0 ? 'neg' : 'pos'}">${fmt(x.amount, cur)}</b></span></label>
        <div class="bank-cat">${x.to ? `<span class="small">Transfer ${x.amount < 0 ? 'to' : 'from'} ${esc(accountById(l, x.to)?.name || '?')}</span>` : `<select data-act="bankCat" data-i="${i}" aria-label="Category">${api.categoryOptions(x.category)}</select>`}${x.guessed && (x.category || x.to) ? `<small class="guess">Matched to “${esc(x.guessed)}”</small>` : ''}
          <button class="link" data-act="bankRule" data-i="${i}">Rule</button></div></li>`).join('')}</ul>
      <div class="buttons pad"><button data-act="bankCancel">Cancel</button><button class="primary" data-act="bankGo">Import ${n} transaction${n === 1 ? '' : 's'}</button></div>`;
  };
  let ocr = null;
  actions.bankHow = (el) => { sessionStorage.setItem('bankHow', el.dataset.v); api.render(); };
  actions.bankAcctPick = (el) => sessionStorage.setItem('bankAcct', el.value);
  const loadTesseract = async () => {
    if (window.Tesseract) return window.Tesseract;
    await new Promise((res, rej) => { const sc = document.createElement('script'); sc.src = 'vendor/tesseract/tesseract.min.js'; sc.onload = res; sc.onerror = () => rej(new Error("Couldn't load the text reader")); document.head.appendChild(sc); });
    return window.Tesseract;
  };
  // Read a photographed receipt on the device
  api.readReceipt = async (file) => {
    const base = new URL('vendor/tesseract/', location.href).href;
    const T = await loadTesseract();
    const worker = await T.createWorker('eng', 1, { workerPath: base + 'worker.min.js', corePath: base, langPath: base + 'lang', workerBlobURL: false, gzip: true, cacheMethod: 'none' });
    try { const { data } = await worker.recognize(file); return parseReceipt(data.text, todayISO()); } finally { await worker.terminate(); }
  };
  actions.bankImage = async (el) => {
    const files = [...el.files]; if (!files.length) return;
    const acct = $('#bankAcct').value; sessionStorage.setItem('bankAcct', acct);
    return startImages(files, acct);
  };
  async function startImages(files, acct, extra = {}) {
    const base = new URL('vendor/tesseract/', location.href).href;
    const texts = [];
    try {
      ocr = { label: 'Getting the text reader ready…', pct: 0 }; api.render();
      const T = await loadTesseract();
      const worker = await T.createWorker('eng', 1, {
        workerPath: base + 'worker.min.js', corePath: base, langPath: base + 'lang', workerBlobURL: false, gzip: true, cacheMethod: 'none',
        logger: (m) => { if (m.status === 'recognizing text') { ocr = { label: `Reading image ${texts.length + 1} of ${files.length}…`, pct: (texts.length + m.progress) / files.length }; updateOcr(); } },
      });
      await worker.setParameters({ preserve_interword_spaces: '1' });
      for (const f of files) { const { data } = await worker.recognize(f); texts.push(data.text); }
      await worker.terminate();
    } catch (e) { ocr = null; api.render(); alert("Couldn't read the image: " + (e.message || e)); return; }
    ocr = null;
    // Lines from different screenshots that are identical are probably the overlap between them
    const per = texts.map((t) => parseStatementText(t, todayISO()));
    const lines = [], seen = new Map();
    per.forEach((ls, img) => ls.forEach((x) => {
      const k = `${x.date}|${x.amount}|${normPayee(x.payee)}`;
      const prev = seen.get(k);
      lines.push({ ...x, overlap: prev !== undefined && prev !== img });
      if (prev === undefined) seen.set(k, img);
    }));
    if (!lines.length) { api.render(); alert('No lines with a date and an amount were found. Try a clearer or closer image, or paste the text instead.'); return; }
    bank = { account: acct, step: 'review', editable: true, source: files.length > 1 ? `${files.length} images` : 'image', ...extra };
    prepare(lines); api.render();
  }
  const updateOcr = () => { const m = $('.ocr-progress'); if (m) { m.querySelector('b').textContent = ocr.label; m.querySelector('.meter-fill').style.width = Math.round(ocr.pct * 100) + '%'; } else api.render(); };
  actions.bankPasteGo = () => {
    const text = $('#bankPaste').value;
    const acct = $('#bankAcct').value; sessionStorage.setItem('bankAcct', acct);
    const lines = parseStatementText(text, todayISO());
    if (!lines.length) { alert('No lines with a date and an amount were found. Each line needs a date, a description and an amount with pence, such as 23.45.'); return; }
    bank = { account: acct, step: 'review', editable: true, source: 'pasted text' };
    prepare(lines); api.render();
  };
  const matchNote = (x) => {
    const l = L();
    if (x.replaceId) { const t = l.transactions.find((y) => y.id === x.replaceId); return `<small class="match">Updates the automatic entry for ${esc(t?.payee || '')} (${fmt(Math.abs(t?.amount || 0), currencyOf(l, bank.account))})</small>`; }
    if (x.sched) return `<small class="match">Matches scheduled “${esc(x.sched.payee)}” due ${fmtDate(x.sched.due)}; marks it as paid</small>`;
    if (x.pairId) { const t = l.transactions.find((y) => y.id === x.pairId); return `<small class="match">Other half of “${esc(t?.payee || '')}” in ${esc(accountById(l, t?.account)?.name || '')} on ${fmtDate(t?.date)}: links them as one transfer</small>`; }
    return '';
  };
  function ocrReview(head, a, cur, n) {
    const l = L();
    return `${head}<section class="card"><p><b>${bank.lines.length}</b> lines read from the ${esc(bank.source)} for <b>${esc(a.name)}</b>.
        ${bank.lines.filter((x) => x.dup).length} already in the app${bank.lines.some((x) => x.overlap) ? ` and ${bank.lines.filter((x) => x.overlap).length} repeated between screenshots` : ''} are unticked.</p>
      ${bank.cardTurned ? `<p class="bill-ok small">Spending on this card was printed as money in, so it's been turned round: spending is money out, and payments to the card money in. <button class="link" data-act="bankKeepSigns">Keep it as printed</button></p>` : ''}
      <p class="foot">${bank.source === 'PDF' ? 'Lines are read from the PDF\'s layout, so check each one.' : 'Text read from images can contain mistakes, so check each line.'} Fix any date, description or amount here. Amounts are negative for money out. Lines marked <b>check</b> had their direction guessed; tap ± to flip it.</p></section>
      ${bank.summary ? billCard(a, cur) : ''}
      <ul class="list bank-list">${bank.lines.map((x, i) => `<li class="bank-row ocr ${x.dup || x.overlap ? 'dup' : ''}">
        <label class="bank-top"><input type="checkbox" data-act="bankUse" data-i="${i}" ${x.use ? 'checked' : ''}>
          <span class="p"><small>${x.dup ? 'Already entered' : x.overlap ? 'Repeated in another screenshot' : x.how === 'guess' ? '<b class="warn">check</b> direction guessed' : x.how === 'balance' ? 'direction from the balance' : ''}</small>${matchNote(x)}</span></label>
        <div class="ocr-fields">
          <input type="date" value="${x.date}" data-on="change" data-act="ocrEdit" data-i="${i}" data-f="date" aria-label="Date">
          <input value="${esc(x.payee)}" data-on="change" data-act="ocrEdit" data-i="${i}" data-f="payee" aria-label="Description">
          <span class="ocr-amt"><button class="flip" data-act="ocrFlip" data-i="${i}" aria-label="Flip between in and out">±</button><input inputmode="decimal" value="${(x.amount / 100).toFixed(2)}" data-on="change" data-act="ocrEdit" data-i="${i}" data-f="amount" aria-label="Amount" class="${x.amount < 0 ? 'neg' : 'pos'}"></span>
        </div>
        <div class="bank-cat">${x.to ? `<span class="small">Transfer ${x.amount < 0 ? 'to' : 'from'} ${esc(accountById(l, x.to)?.name || '?')}</span>` : `<select data-act="bankCat" data-i="${i}" aria-label="Category">${api.categoryOptions(x.category)}</select>`}${x.guessed && (x.category || x.to) ? `<small class="guess">Matched to “${esc(x.guessed)}”</small>` : ''}
          <button class="link" data-act="bankRule" data-i="${i}">Rule</button></div></li>`).join('')}</ul>
      <div class="buttons pad"><button data-act="bankCancel">Cancel</button><button class="primary" data-act="bankGo">Import ${n} transaction${n === 1 ? '' : 's'}</button></div>`;
  }
  // After a correction, check again for duplicates and rules
  const recheck = (i) => {
    const l = L(), x = bank.lines[i];
    const used = new Set(bank.lines.filter((y, j) => j !== i && y.dupId).map((y) => y.dupId));
    const dup = findDuplicate(l, bank.account, x, used);
    x.dup = !!dup; x.dupId = dup?.id; x.use = !dup && !x.overlap;
  };
  actions.ocrEdit = (el) => {
    const i = +el.dataset.i, x = bank.lines[i];
    if (el.dataset.f === 'amount') { const v = parseMoney(el.value); if (v !== null) x.amount = v; x.how = 'edited'; }
    else if (el.dataset.f === 'date') { if (el.value) x.date = el.value; }
    else x.payee = el.value.trim();
    recheck(i); api.render();
  };
  actions.ocrFlip = (el) => { const i = +el.dataset.i; bank.lines[i].amount = -bank.lines[i].amount; bank.lines[i].how = 'edited'; recheck(i); api.render(); };
  actions.bankFile = async (el) => {
    const f = el.files[0]; if (!f) return;
    const acct = $('#bankAcct').value; sessionStorage.setItem('bankAcct', acct);
    if (/\.pdf$/i.test(f.name) || f.type === 'application/pdf') { await startPdf(f, acct); return; }
    const text = await api.decodeFile(f);
    if (startText(text, acct)) api.render();
  };
  // Read a statement file's text into the review (or the column step). Returns false if nothing was found.
  function startText(text, acct, extra = {}) {
    if (/<OFX>|OFXHEADER|<STMTTRN>/i.test(text)) {
      const o = parseOFX(text);
      if (!o.rows.length) { alert('No transactions found in that file.'); return false; }
      bank = { account: acct, step: 'review', ...extra };
      prepare(o.rows);
      return true;
    }
    const rows = parseCSV(text);
    if (rows.length < 2) { alert('No rows found in that file.'); return false; }
    // a bank's export format is remembered by its column headings
    const sig = csvSignature(rows);
    const known = L().settings?.csvFormats?.[sig];
    bank = { account: acct, rows, map: known ? { ...known } : guessMapping(rows), step: 'map', sig, ...extra };
    if (known) {
      const lines = csvLines(rows, bank.map);
      if (lines.length) { bank.step = 'review'; bank.usedFormat = known.name || 'saved'; prepare(lines); }
    }
    return true;
  }
  // Text-based PDF statements: the text is read on this device with PDF.js, line by line
  // forms: also the PDF's title and what's typed into any form boxes (HMRC's P11D and P60 are forms)
  async function pdfText(blob, { forms = false } = {}) {
    const lib = await import(/* @vite-ignore */ new URL('vendor/pdfjs/pdf.min.mjs', location.href).href);
    lib.GlobalWorkerOptions.workerSrc = new URL('vendor/pdfjs/pdf.worker.min.mjs', location.href).href;
    const doc = await lib.getDocument({ data: new Uint8Array(await blob.arrayBuffer()), isEvalSupported: false, disableFontFace: true }).promise;
    const out = [];
    let title = '';
    if (forms) { try { const m = await doc.getMetadata(); title = [m?.info?.Title, m?.info?.Subject].filter(Boolean).join(' '); } catch { /* none */ } }
    for (let i = 1; i <= doc.numPages; i++) {
      const page = await doc.getPage(i);
      if (forms) {
        if (title) out.push(title);
        try { for (const an of await page.getAnnotations()) { const v = an.fieldValue ?? an.textContent?.join?.(' '); if (typeof v === 'string' && v.trim()) out.push(`${an.alternativeText || an.fieldName || ''} ${v}`.trim()); } } catch { /* no form boxes */ }
      }
      const tc = await page.getTextContent();
      const rows = new Map();
      // words on one printed line can sit at slightly different heights (a bold amount beside
      // smaller text), so anything within a few points joins the same line
      const ys = [];
      for (const it of tc.items) {
        if (!it.str?.trim()) continue;
        const y0 = it.transform[5], x = it.transform[4];
        const y = ys.find((v) => Math.abs(v - y0) <= 4) ?? (ys.push(y0), y0);
        (rows.get(y) || rows.set(y, []).get(y)).push({ x, s: it.str, w: it.width || 0 });
      }
      for (const y of [...rows.keys()].sort((a, b) => b - a)) {
        const items = rows.get(y).sort((a, b) => a.x - b.x);
        let line = '', end = null;
        for (const it of items) { line += (end != null && it.x - end > 6 ? '   ' : end != null ? ' ' : '') + it.s; end = it.x + it.w; }
        out.push(line.trim());
      }
      out.push(PAGE_BREAK);
    }
    return out.join('\n');
  }
  async function startPdf(blob, acct, extra = {}) {
    let text;
    try { ocr = { label: 'Reading the PDF…', pct: 0.3 }; api.render(); text = await pdfText(blob); } catch (e) { ocr = null; api.render(); alert("Couldn't read that PDF: " + (e.message || e)); return false; }
    ocr = null;
    // a card statement's summary (balance, minimum, due date) also dates the lines, which show no year
    const summary = parseCardSummary(text);
    const lines = parseStatementText(text, summary?.to || todayISO());
    if (!lines.length) { api.render(); alert(text.trim() ? 'No lines with a date and an amount were found in that PDF.' : 'That PDF has no text in it (it may be a scan). Save a screenshot of it instead.'); return false; }
    bank = { account: acct, step: 'review', editable: true, source: 'PDF', summary, ...extra };
    prepare(lines);
    if (summary) settleBill();
    api.render();
    return true;
  }

  // ---------- card statements: check the lines against the summary, and find the payment
  const addDays = (iso, n) => new Date(Date.parse(iso) + n * 86400000).toISOString().slice(0, 10);
  const GENERIC = new Set(['card', 'credit', 'account', 'the', 'bank', 'plc', 'ltd', 'limited', 'services', 'europe', 'cashback', 'platinum', 'gold', 'rewards']);
  const cardWords = (a) => {
    const w = `${a?.name || ''} ${a?.institution || ''}`.toLowerCase().split(/[^a-z]+/).filter((x) => x.length > 2 && !GENERIC.has(x));
    if (w.some((x) => ['amex', 'american', 'express'].includes(x))) w.push('amex', 'american', 'amer');
    return new Set(w);
  };
  const CARD_PAYEE = /\bamerican\s*exp|\bamex\b/i;
  const forCard = (acct, payee) => { const w = cardWords(accountById(L(), acct)); return (payee || '').toLowerCase().split(/[^a-z]+/).some((x) => x.length > 2 && w.has(x)); };
  const billTotals = () => {
    const s = bank.summary, ins = bank.lines.filter((x) => x.amount > 0).reduce((t, x) => t + x.amount, 0), outs = bank.lines.filter((x) => x.amount < 0).reduce((t, x) => t - x.amount, 0);
    const known = s.credits != null && s.debits != null;
    return { ins, outs, known, ok: known && Math.abs(ins - s.credits) <= 1 && Math.abs(outs - s.debits) <= 1 };
  };
  function settleBill() {
    const l = L(), card = bank.account, s = bank.summary, today = todayISO();
    // when the lines add up to the statement, their in/out directions are right
    if (billTotals().ok) for (const x of bank.lines) if (x.how === 'guess') x.how = 'statement';
    // the bill is paid from a current account, by a payment named after the card for exactly the balance
    const payers = l.accounts.filter((a) => !a.closed && a.id !== card && a.type === 'current' && currencyOf(l, a.id) === currencyOf(l, card));
    const isPayer = (id) => payers.some((a) => a.id === id);
    const from = s.to || addDays(s.due, -25), until = addDays(s.due, 10), want = -s.closing;
    const named = (t) => t.to === card || (!t.to && !t.splits?.length && (CARD_PAYEE.test(t.payee || '') || forCard(card, t.payee)));
    const byDue = (x, y) => Math.abs(Date.parse(x.date) - Date.parse(s.due)) - Math.abs(Date.parse(y.date) - Date.parse(s.due));
    const near = l.transactions.filter((t) => t.amount < 0 && isPayer(t.account) && t.date > from && t.date <= until && named(t));
    // exactly the balance; failing that, a payment named after the card for another amount (a miskeyed entry)
    const t = near.filter((x) => x.amount === want).sort(byDue)[0] || near.sort(byDue)[0];
    // the account the card is usually paid from
    const usual = l.transactions.filter((x) => (x.to === card || CARD_PAYEE.test(x.payee || '')) && isPayer(x.account)).map((x) => x.account);
    const payer = t?.account || usual[usual.length - 1] || payers[0]?.id;
    const same = t && t.amount === want, linked = t && t.to === card;
    const b = !t ? { kind: 'none', pick: 'leave' } : { kind: linked ? (same ? 'paid' : 'diffLinked') : (same ? 'plain' : 'diffPlain'), txn: t.id, pick: !linked && same ? 'link' : 'leave' };
    b.payer = payer; b.canPay = !!payers.length;
    bank.bill = b;
  }
  actions.billPick = (el) => { bank.bill.pick = el.value; };
  actions.billFrom = (el) => { bank.bill.payer = el.value; };
  function billCard(a, cur) {
    const l = L(), s = bank.summary, b = bank.bill, tot = billTotals();
    const check = !tot.known ? '' : tot.ok
      ? `<p class="bill-ok">✓ The lines add up to the statement: ${fmt(tot.ins, cur)} in and ${fmt(tot.outs, cur)} out.</p>`
      : `<p class="bill-warn">These lines don't add up to the statement. The lines come to ${fmt(tot.ins, cur)} in and ${fmt(tot.outs, cur)} out; the statement says ${fmt(s.credits, cur)} in and ${fmt(s.debits, cur)} out. Check for a missing line or a wrong amount.</p>`;
    const head = `<p>Balance <b>${fmt(s.closing, cur)}</b>${s.minimum != null ? ` · minimum ${fmt(s.minimum, cur)}` : ''} · due <b>${fmtDate(s.due)}</b></p>${check}`;
    if (!b || !b.canPay || !s.closing) return `<section class="card bill"><h3>This statement</h3>${head}</section>`;
    const t = b.txn && l.transactions.find((x) => x.id === b.txn);
    const fromName = (id) => esc(accountById(l, id)?.name || '');
    const entry = t ? `<div class="bill-entry"><span>${fromName(t.account)}: “${esc(t.payee || 'Transfer')}” on ${fmtDate(t.date)}</span><b>${fmt(-t.amount, cur)}</b></div>` : '';
    const radio = (v, label) => `<label class="check"><input type="radio" name="billPick" value="${v}" data-on="change" data-act="billPick" ${b.pick === v ? 'checked' : ''}> ${label}</label>`;
    const bill = fmt(s.closing, cur);
    let body = '';
    if (b.kind === 'paid') body = `${entry}<p class="bill-ok">✓ Paid in full by this transfer.</p>`;
    else if (b.kind === 'diffPlain') body = `${entry}<p class="bill-warn">This payment is ${fmt(-t.amount, cur)}, but the bill is ${bill}. Was it keyed wrongly?</p>${radio('linkFix', `Change it to ${bill} and make it a transfer to ${esc(a.name)}`)}${radio('link', `Make it a transfer, keeping ${fmt(-t.amount, cur)}`)}${radio('leave', 'Leave it as it is')}`;
    else if (b.kind === 'diffLinked') body = `${entry}<p class="bill-warn">This transfer is ${fmt(-t.amount, cur)}, but the bill is ${bill}. Was it keyed wrongly?</p>${radio('fix', `Change it to ${bill}`)}${radio('leave', 'Leave it as it is')}`;
    else if (b.kind === 'plain') body = `${entry}<p class="small">This looks like the payment for this bill.</p>${radio('link', `Make it a transfer to ${esc(a.name)}`)}${radio('leave', 'Leave it as it is')}`;
    else body = `<p class="small">No payment of ${bill} found in ${l.accounts.filter((x) => !x.closed && x.type === 'current').length > 1 ? 'your current accounts' : fromName(b.payer)} between ${fmtDate(s.to || addDays(s.due, -25))} and ${fmtDate(addDays(s.due, 10))}.</p>
      ${radio('add', `Add a transfer of ${bill} on ${fmtDate(s.due)} from <select data-on="change" data-act="billFrom" aria-label="Pay from">${l.accounts.filter((x) => !x.closed && x.id !== a.id && x.type === 'current' && currencyOf(l, x.id) === cur).map((x) => `<option value="${x.id}" ${x.id === b.payer ? 'selected' : ''}>${esc(x.name)}</option>`).join('')}</select>`)}${radio('leave', "Don't add one")}`;
    return `<section class="card bill"><h3>This statement</h3>${head}<h3>Paying it</h3>${body}</section>`;
  }
  // what the choice on the bill card does when the lines are imported
  function billOps() {
    const b = bank.bill, s = bank.summary, card = bank.account, l = L(), out = { ops: [], txns: [] };
    if (!b || b.pick === 'leave') return out;
    const t = b.txn && l.transactions.find((x) => x.id === b.txn);
    if (t && b.pick === 'link') out.ops.push({ type: 'bulkPatch', patches: [{ id: t.id, to: card, category: null }] });
    if (t && b.pick === 'linkFix') out.ops.push({ type: 'bulkPatch', patches: [{ id: t.id, to: card, category: null, amount: -s.closing }] });
    if (t && b.pick === 'fix') out.ops.push({ type: 'bulkPatch', patches: [{ id: t.id, amount: -s.closing }] });
    if (b.pick === 'add' && b.payer) out.txns.push({ id: uid('t'), date: s.due, account: b.payer, to: card, amount: -s.closing, payee: accountById(l, card)?.name || 'Card payment', memo: `Statement balance, due ${fmtDate(s.due)}`, category: null, cleared: false });
    return out;
  }
  // each page's text of a PDF, read on this device
  // one entry per page, blank ones (scans) included so page numbers stay right
  api.pdfPages = async (file) => (await pdfText(file, { forms: true })).split(PAGE_BREAK).slice(0, -1).map((t) => t.trim());
  // the text of a PDF or a screenshot, read on this device
  api.readText = async (file) => {
    if (/\.pdf$/i.test(file.name || '') || file.type === 'application/pdf') return pdfText(file);
    const base = new URL('vendor/tesseract/', location.href).href;
    const T = await loadTesseract();
    const worker = await T.createWorker('eng', 1, { workerPath: base + 'worker.min.js', corePath: base, langPath: base + 'lang', workerBlobURL: false, gzip: true, cacheMethod: 'none' });
    try { await worker.setParameters({ preserve_interword_spaces: '1' }); const { data } = await worker.recognize(file); return data.text; } finally { await worker.terminate(); }
  };
  api.bankStartPdf = (blob, acct, extra) => { location.hash = '#/bank'; return startPdf(blob, acct, extra); };
  api.bankStartText = (text, acct, extra) => { const ok = startText(text, acct, extra); if (ok) { location.hash = '#/bank'; api.render(); } return ok; };
  api.bankStartImages = (files, acct, extra) => { location.hash = '#/bank'; return startImages(files, acct, extra); };
  api.bankBusy = () => !!bank;
  // the column headings of a CSV, and an OFX file's account number, to recognise which account a file is for
  api.statementClues = (text) => {
    const ofx = text.match(/<ACCTID>\s*([^<\r\n]+)/i);
    if (ofx) return { kind: 'ofx', acctId: ofx[1].trim(), key: 'ofx:' + ofx[1].trim().replace(/\D/g, '').slice(-4) };
    const rows = parseCSV(text);
    return rows.length > 1 ? { kind: 'csv', key: 'csv:' + csvSignature(rows), sample: rows.slice(0, 4).flat().join(' ') } : { kind: 'none' };
  };
  const csvSignature = (rows) => { const m = guessMapping(rows); return (rows[m.headerRow] || []).map((x) => String(x).trim().toLowerCase()).join('|'); };
  actions.bankMap = (el) => {
    bank.map[el.dataset.f] = +el.value;
    if (el.dataset.f === 'amount' && +el.value >= 0) { bank.map.out = -1; bank.map.in = -1; }
    if (['out', 'in'].includes(el.dataset.f) && +el.value >= 0) bank.map.amount = -1;
    api.render();
  };
  actions.bankFlip = (el) => { bank.map.flip = el.checked; };
  actions.bankKeepSigns = () => { bank.keepSigns = true; prepare(bank.rawLines.map((x) => ({ ...x }))); bank.keepSigns = false; api.render(); };
  actions.bankMapped = () => {
    const lines = csvLines(bank.rows, bank.map);
    if (!lines.length) { alert('No lines with a date and an amount. Check the columns.'); return; }
    if (bank.sig) {
      const name = accountById(L(), bank.account)?.institution || accountById(L(), bank.account)?.name || 'this bank';
      const formats = { ...(L().settings?.csvFormats || {}), [bank.sig]: { ...bank.map, name } };
      api.store.apply({ type: 'setSettings', settings: { csvFormats: formats }, noUndo: true });
    }
    bank.step = 'review'; prepare(lines); api.render();
  };
  function prepare(lines) {
    const l = L(), used = new Set(), index = similarIndex(l), acct = bank.account;
    // a credit card: spending is money out, payments money in, whatever way the file prints them
    bank.cardTurned = false; bank.rawLines = lines;
    if (accountById(l, acct)?.type === 'credit' && !bank.keepSigns && cardSignsBackwards(lines)) { lines = lines.map((x) => ({ ...x, amount: -x.amount })); bank.cardTurned = true; }
    const usedSched = new Set(), usedPair = new Set();
    const near = (a, b, d) => Math.abs(Date.parse(a) - Date.parse(b)) <= d * 86400000;
    const close = (a, b) => Math.sign(a) === Math.sign(b) && Math.abs(a - b) <= Math.max(100, Math.abs(b) * 0.2);
    const sameName = (a, b) => { const wa = payeeWords(a), wb = new Set(payeeWords(b)); return wa.length && wa.some((w) => wb.has(w)); };
    bank.lines = lines.map((line) => {
      const dup = findDuplicate(l, acct, line, used);
      if (dup) used.add(dup.id);
      const r = applyRules(l, { ...line, account: acct }, index);
      const x = { ...line, raw: line.raw || [line.payee, line.memo].filter(Boolean).join(' · '), payee: r.payee || line.payee, category: r.category, to: r.to && r.to !== acct ? r.to : null, rule: !!r.rule, guessed: r.guessed ? r.like : null, dup: !!dup, dupId: dup?.id, use: !dup && !line.overlap };
      if (dup) return x;
      // an automatic schedule entry for a bill whose amount changed: update it rather than add another
      const auto = l.transactions.find((t) => t.scheduleId && !used.has(t.id) && t.account === acct && !t.to && near(t.date, line.date, 5) && close(line.amount, t.amount) && sameName(line.raw || line.payee, t.payee));
      if (auto) { used.add(auto.id); x.replaceId = auto.id; x.payee = auto.payee; x.category = auto.category; return x; }
      // a scheduled payment that's due: enter it with the bank's figures and move the schedule on
      const s = l.schedules.find((s) => s.next && !s.done && !usedSched.has(s.id) && !s.template.calc
        && ((s.template.account === acct && close(line.amount, s.template.amount)) || (s.template.to === acct && close(line.amount, -s.template.amount)))
        && near(s.next, line.date, 7) && (sameName(line.raw || line.payee, s.template.payee) || Math.abs(line.amount) === Math.abs(s.template.amount)));
      if (s) { usedSched.add(s.id); x.sched = { id: s.id, due: s.next, payee: s.template.payee }; x.payee = s.template.payee || x.payee; if (!s.template.to) x.category = s.template.category || x.category; else x.to = s.template.account === acct ? s.template.to : s.template.account; return x; }
      // the other half of a transfer entered in another account as a plain payment
      if (!x.to) {
        const other = l.transactions.find((t) => !usedPair.has(t.id) && !t.to && !t.inv && !t.splits?.length && t.account !== acct && t.amount === -line.amount
          && near(t.date, line.date, 4) && currencyOf(l, t.account) === currencyOf(l, acct) && (!t.category || /transfer|tfr|trf|xfer/i.test(`${t.payee} ${t.memo} ${categoryName(l, t.category) || ''}`) || (accountById(l, acct)?.type === 'credit' && forCard(acct, t.payee))));
        if (other) { usedPair.add(other.id); x.pairId = other.id; x.to = other.account; x.category = null; }
      }
      return x;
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
    x.category = el.value || null; x.guessed = null;
  };
  actions.bankRule = (el) => {
    const x = bank.lines[+el.dataset.i];
    const words = normPayee(x.payee).split(' ').slice(0, 2).join(' ') || x.payee;
    ruleForm({ id: uid('r'), text: words, category: x.category, rename: x.payee !== x.raw ? x.payee : '' }, true, (rule) => {
      for (const y of bank.lines) if (`${y.raw}`.toLowerCase().includes(rule.text.toLowerCase())) { y.category = rule.category; y.to = rule.to && rule.to !== bank.account ? rule.to : null; if (rule.rename) y.payee = rule.rename; y.rule = true; }
      api.render();
    });
  };
  actions.bankCancel = () => { const back = bank?.inbox; bank = null; ocr = null; if (back) location.hash = '#/inbox'; else api.render(); };
  actions.bankRemap = () => { bank.step = 'map'; bank.usedFormat = null; api.render(); };
  actions.bankGo = () => {
    const lines = bank.lines.filter((x) => x.use && x.amount);
    if (!lines.length) { alert('Nothing ticked to import.'); return; }
    const ops = [], patches = [], dels = [];
    const txns = [];
    for (const x of lines) {
      if (x.replaceId) { patches.push({ id: x.replaceId, amount: x.amount, date: x.date, cleared: true, ...(x.fitid ? { fitid: x.fitid } : {}) }); continue; }
      const t = { id: uid('t'), date: x.date, account: bank.account, amount: x.amount, payee: x.payee, memo: x.memo || '', category: x.to ? null : x.category, to: null, cleared: true, fitid: x.fitid || undefined };
      if (x.to) { // transfer: store on the paying side
        if (x.amount < 0) { t.to = x.to; } else { t.account = x.to; t.to = bank.account; t.amount = -x.amount; }
      }
      if (x.pairId) dels.push(x.pairId);
      if (x.sched) { t.scheduleId = x.sched.id; ops.push({ type: 'enterSchedule', scheduleId: x.sched.id, dueDate: x.sched.due, txn: t }); continue; }
      txns.push(t);
    }
    const bill = bank.summary ? billOps() : { ops: [], txns: [] };
    txns.push(...bill.txns); ops.push(...bill.ops);
    if (dels.length) ops.push({ type: 'bulkDelete', ids: dels });
    if (patches.length) ops.push({ type: 'bulkPatch', patches });
    api.store.apply({ type: 'importBatch', accounts: [], categories: [], transactions: txns }, ...ops);
    api.toast(`Imported ${lines.length} transaction${lines.length === 1 ? '' : 's'}${bill.ops.length || bill.txns.length ? ', and the bill payment updated' : ops.length ? ', with schedules and transfers matched' : ''}`);
    const id = bank.account, inbox = bank.inbox; bank = null;
    if (inbox) { api.inboxDone?.(inbox, id); return; }
    location.hash = '#/acct/' + id;
  };

  api.moreItems.push({ html: () => `<li><a class="row" href="#/bank"><span>Import a bank statement (file, screenshot or scan)</span><span>›</span></a></li>` });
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
    return `<p class="pad small list-hint">Every payment due in the period, with the balance after it. Tap one to change it.</p><div class="seg small up-days">${[30, 60, 90].map((d) => `<button class="${d === days ? 'on' : ''}" data-act="upDays" data-v="${d}">${d} days</button>`).join('')}</div>
      ${u.dups.length ? `<section class="card dup-card"><h2>Possible duplicates</h2><p class="small">These appear twice, with the same payee and amount a few days apart. Projected balances count both.</p>
        <ul class="dup-list">${u.dups.map((r) => { const a = r.dupOf, b = r; const src = (x) => x.entered ? 'entered transaction' : 'scheduled'; const an = (x) => esc(accountById(l, x.txn.account)?.name || '');
          return `<li><b>${esc(b.txn.payee)}</b> ${fmt(Math.abs(b.txn.amount), currencyOf(l, b.txn.account))}<br><small>${fmtDate(a.date)} in ${an(a)} (${src(a)}) and ${fmtDate(b.date)} in ${an(b)} (${src(b)})</small>
            <div class="dup-btns">${[a, b].map((x) => `<button data-act="${x.entered ? 'editTxn' : 'editSchedule'}" data-id="${x.entered ? x.txn.id : x.schedule.id}">Open the one in ${an(x)}</button>`).join('')}</div></li>`; }).join('')}</ul></section>` : ''}
      ${u.overdrawn.map((o) => `<div class="notice warn-notice"><b>${esc(o.account.name)} goes overdrawn on ${fmtDate(o.date)}</b><span>${fmt(o.balance, currencyOf(l, o.account.id))}</span></div>`).join('')}
      ${due.length ? `<div class="period-head"><h2>Due now</h2></div><ul class="list">${due.map((s) => `<li class="sched due"><div class="row"><span class="p"><b>${esc(s.template.payee || 'Transfer')}</b><small>Due ${fmtDate(s.next)} · ${esc(accountById(l, s.template.account)?.name || '')}</small></span><span class="a"><b>${fmt(s.template.to ? -s.template.amount : s.template.amount, currencyOf(l, s.template.account))}</b></span></div>
        <div class="sched-btns"><button data-act="skipSchedule" data-id="${s.id}">Skip</button><button class="primary" data-act="enterSchedule" data-id="${s.id}">Enter</button></div></li>`).join('')}</ul>` : ''}
      ${groups.size ? [...groups.entries()].map(([d, rows]) => `<div class="period-head"><h2>${fmtDate(d)}</h2><span>${dayName(d)}</span></div>
        <ul class="list">${rows.map((r) => { const t = r.txn; const a = accountById(l, t.account); const after = r.after[t.account];
          return `<li><a href="#" class="row${r.dupOf || r.hasDup ? ' dup' : ''}" ${r.entered ? `data-act="editTxn" data-id="${t.id}"` : `data-act="editSchedule" data-id="${r.schedule.id}"`}><span class="p"><b>${esc(t.payee || (t.to ? 'Transfer' : '—'))}${r.dupOf || r.hasDup ? ' <i class="chip warn">duplicate?</i>' : r.entered ? ' <i class="chip">entered</i>' : r.schedule?.auto ? ' <i class="chip">auto</i>' : ''}</b><small>${esc(a?.name || '')}${t.to ? ' → ' + esc(accountById(l, t.to)?.name || '') : ''}${r.schedule ? ' · ' + FREQUENCIES[r.schedule.freq] : ''}</small></span>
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
