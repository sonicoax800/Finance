// More › Rules (#/rules): rules with conditions for imported transactions, in order, first match wins.
// Also "To look at" (#/look): transactions a rule marked for a second look.
import { uid, fmt, fmtDate, accountById, categoryName, parseMoney } from './ledger.js';
import { condsOf, ruleMatches, pastMatches, ruleOps, describeRule, COND_KINDS } from './rules.js';

export function installRules(api) {
  const { esc, actions, views } = api;
  const L = () => api.L;
  const $ = (s, el = document) => el.querySelector(s);
  const names = () => ({ account: (id) => accountById(L(), id)?.name || '?', category: (id) => categoryName(L(), id) || 'No category' });
  const pence = (v) => { const p = parseMoney(String(v || '').replace(/[£,\s]/g, '')); return Number.isFinite(p) && String(v).trim() !== '' ? Math.abs(p) : null; };
  const money = (p) => (p == null ? '' : (p / 100).toFixed(p % 100 ? 2 : 0));

  views.rules = () => {
    const l = L(), N = names();
    const rows = l.rules.map((r, i) => { const d = describeRule(l, r, N); return `<li class="ru-row ${r.off ? 'off' : ''}"><a href="#" class="row" data-act="ruleEdit" data-id="${r.id}"><span class="p"><b>${esc(d.when)}</b><small>→ ${esc(d.then)}${r.off ? ' · paused' : ''}</small></span></a>
      <span class="ru-move"><button class="icon" data-act="ruleMove" data-id="${r.id}" data-v="-1" ${i ? '' : 'disabled'} aria-label="Move up">↑</button><button class="icon" data-act="ruleMove" data-id="${r.id}" data-v="1" ${i < l.rules.length - 1 ? '' : 'disabled'} aria-label="Move down">↓</button></span></li>`; }).join('');
    return `<header><a href="#/more" class="back">‹ More</a><a class="link" href="#/help/bank-import">Help</a></header>
      <h1 class="pad">Rules</h1>
      <p class="pad small ip-intro al-first">For statement imports. Rules run top to bottom and the first one whose conditions all match wins. After the rules, the app falls back to payees it remembers.</p>
      <ul class="list ru-list">${rows || '<li class="empty">No rules yet</li>'}</ul>
      <button class="wide" data-act="ruleNew">＋ Add a rule</button>`;
  };

  // ----- the editor
  const condRow = (k, c) => {
    const v = c[k];
    let input = '';
    if (k === 'text' || k === 'memo') input = `<input name="c_${k}" value="${esc(v || '')}" placeholder="${k === 'text' ? 'e.g. AMAZON' : 'e.g. refund'}">`;
    else if (k === 'over' || k === 'under') input = `<input name="c_${k}" inputmode="decimal" value="${money(v)}" placeholder="£">`;
    else if (k === 'account') input = `<select name="c_account">${L().accounts.filter((a) => !a.closed || a.id === v).map((a) => `<option value="${a.id}" ${a.id === v ? 'selected' : ''}>${esc(a.name)}</option>`).join('')}</select>`;
    else if (k === 'dir') input = `<select name="c_dir"><option value="out" ${v !== 'in' ? 'selected' : ''}>Money out</option><option value="in" ${v === 'in' ? 'selected' : ''}>Money in</option></select>`;
    else if (k === 'days') input = `<span class="ru-days"><input name="c_dfrom" inputmode="numeric" value="${v?.from || ''}" placeholder="1" aria-label="From day"> to <input name="c_dto" inputmode="numeric" value="${v?.to || ''}" placeholder="31" aria-label="To day"></span>`;
    return `<div class="ru-cond" data-k="${k}"><label><span>${COND_KINDS[k]}</span>${input}</label><button type="button" class="icon" data-rm="${k}" aria-label="Remove this condition">✕</button></div>`;
  };
  function ruleForm(r0, isNew, after) {
    const r = { ...r0 }, c = condsOf(r);
    if (isNew && !Object.keys(c).length) c.text = '';
    const keys = Object.keys(COND_KINDS).filter((k) => k in c);
    const wrap = api.modal(isNew ? 'New rule' : 'Edit rule', `<form class="form ru-form">
      <h3 class="sh-h">When all of these match</h3>
      <div class="ru-conds">${keys.map((k) => condRow(k, c)).join('')}</div>
      <label class="ru-add"><span class="sr-only">Add a condition</span><select name="addCond"><option value="">＋ Add a condition</option>${Object.entries(COND_KINDS).map(([k, n]) => `<option value="${k}">${n}</option>`).join('')}</select></label>
      <h3 class="sh-h">Then</h3>
      <label><span>Set</span><select name="mode"><option value="cat" ${!r.to ? 'selected' : ''}>The category</option><option value="to" ${r.to ? 'selected' : ''}>A transfer to or from</option><option value="none" ${!r.to && !r.category && !isNew ? 'selected' : ''}>Neither: the payee's usual category</option></select></label>
      <label class="r-cat"><span>Category</span><select name="category">${api.categoryOptions(r.category)}</select></label>
      <label class="r-to"><span>Account</span><select name="to">${api.accountOptions(r.to)}</select></label>
      <label><span>Change the payee to (optional)</span><input name="rename" value="${esc(r.rename || '')}" placeholder="e.g. Tesco"></label>
      <label><span>Add a note to the memo (optional)</span><input name="note" value="${esc(r.note || '')}"></label>
      <label class="check"><input type="checkbox" name="look" ${r.look ? 'checked' : ''}> Mark it to look at</label>
      <div class="ru-past" aria-live="polite"></div>
      <label class="check"><input type="checkbox" name="past"> <span class="ru-pastlbl">Apply to those past transactions as well</span></label>
      ${isNew ? '' : `<label class="check"><input type="checkbox" name="off" ${r.off ? 'checked' : ''}> Pause this rule</label>`}
      <p class="small">Rules run top to bottom and the first match wins. Change the order on the Rules screen.</p>
      <div class="buttons">${isNew ? '' : '<button type="button" class="danger" data-del>Delete</button>'}<button class="primary">Save rule</button></div></form>`);
    const form = $('form', wrap);
    const read = () => {
      const cc = {};
      for (const el of form.querySelectorAll('.ru-cond')) {
        const k = el.dataset.k;
        if (k === 'text' || k === 'memo') { const v = form[`c_${k}`].value.trim(); if (v) cc[k] = v; }
        else if (k === 'over' || k === 'under') { const v = pence(form[`c_${k}`].value); if (v != null) cc[k] = v; }
        else if (k === 'account') cc.account = form.c_account.value;
        else if (k === 'dir') cc.dir = form.c_dir.value;
        else if (k === 'days') { const f = Math.max(1, Math.min(31, +form.c_dfrom.value || 1)), t = Math.max(f, Math.min(31, +form.c_dto.value || 31)); cc.days = { from: f, to: t }; }
      }
      const mode = form.mode.value;
      return { id: r.id, text: cc.text || null, conds: cc, rename: form.rename.value.trim() || null, note: form.note.value.trim() || null, look: form.look.checked || undefined,
        category: mode === 'cat' ? form.category.value || null : null, to: mode === 'to' ? form.to.value : null, off: form.off?.checked || undefined };
    };
    const sync = () => {
      $('.r-cat', form).hidden = form.mode.value !== 'cat'; $('.r-to', form).hidden = form.mode.value !== 'to';
      const x = read(), hits = Object.keys(x.conds).length ? pastMatches(L(), x) : [];
      const total = hits.reduce((t, h) => t + Math.abs(h.amount), 0);
      $('.ru-past', form).innerHTML = Object.keys(x.conds).length ? `<p class="small">Matches <b>${hits.length}</b> past transaction${hits.length === 1 ? '' : 's'}${hits.length ? `, ${fmt(total)} in all` : ''}.${hits.length ? ` Latest: ${[...hits].sort((a, b) => b.date.localeCompare(a.date)).slice(0, 3).map((h) => `${esc(h.payee || '')} ${fmtDate(h.date)}`).join('; ')}.` : ''}</p>` : '<p class="small">Add at least one condition.</p>';
      form.past.disabled = !hits.length; $('.ru-pastlbl', form).textContent = hits.length ? `Apply to those ${hits.length} now as well` : 'Apply to past transactions as well';
    };
    form.addEventListener('input', sync); form.addEventListener('change', sync);
    form.addCond.addEventListener('change', () => {
      const k = form.addCond.value; form.addCond.value = '';
      if (!k || form.querySelector(`.ru-cond[data-k="${k}"]`)) return;
      $('.ru-conds', form).insertAdjacentHTML('beforeend', condRow(k, k === 'dir' ? { dir: 'out' } : {}));
      form.querySelector(`.ru-cond[data-k="${k}"] input, .ru-cond[data-k="${k}"] select`)?.focus(); sync();
    });
    form.addEventListener('click', (e) => { const b = e.target.closest('[data-rm]'); if (b) { b.closest('.ru-cond').remove(); sync(); } });
    sync();
    api.onNewCategory(form.category);
    $('[data-del]', form)?.addEventListener('click', () => { api.store.apply({ type: 'deleteRule', id: r.id }); api.closeModal(); });
    form.addEventListener('submit', (e) => {
      e.preventDefault();
      const rule = read();
      if (!Object.keys(rule.conds).length) { alert('Add at least one condition.'); return; }
      const ops = [{ type: 'upsertRule', rule }];
      let n = 0;
      if (form.past.checked) for (const t of pastMatches(L(), rule)) { const u = ruleOps(L(), rule, t); if (JSON.stringify(u) !== JSON.stringify(t)) { ops.push({ type: 'upsertTxn', txn: u }); n++; } }
      api.store.apply(...ops);
      api.closeModal(); if (n) api.toast(`Rule saved and ${n} past transaction${n === 1 ? '' : 's'} changed`);
      after?.(rule);
    });
  }
  api.ruleForm = ruleForm;
  actions.ruleNew = () => ruleForm({ id: uid('r') }, true);
  actions.ruleEdit = (el, e) => { e?.preventDefault?.(); ruleForm({ ...L().rules.find((r) => r.id === el.dataset.id) }, false); };
  actions.ruleMove = (el) => {
    const ids = L().rules.map((r) => r.id), i = ids.indexOf(el.dataset.id), j = i + +el.dataset.v;
    if (i < 0 || j < 0 || j >= ids.length) return;
    [ids[i], ids[j]] = [ids[j], ids[i]];
    api.store.apply({ type: 'orderRules', ids });
  };
  api.ruleMatches = ruleMatches;

  // ----- to look at
  const looks = () => L().transactions.filter((t) => t.look).sort((a, b) => b.date.localeCompare(a.date));
  api.notices.push(() => { const n = looks().length; return n ? `<a class="notice" href="#/look"><b>${n} transaction${n === 1 ? '' : 's'} to look at</b><span>Marked by a rule</span></a>` : ''; });
  views.look = () => {
    const xs = looks();
    return `<header><a href="#/" class="back">‹ Accounts</a></header><h1 class="pad">To look at</h1>
      <p class="pad small ip-intro al-first">Imported transactions a rule marked for a second look. Tap one to check or change it, then mark it done.</p>
      <ul class="list">${xs.map((t) => `<li class="ru-look"><a href="#" class="row" data-act="lookOpen" data-id="${t.id}"><span class="p"><b>${esc(t.payee || 'Payment')}</b><small>${fmtDate(t.date)} · ${esc(accountById(L(), t.account)?.name || '')} · ${esc(categoryName(L(), t.category) || (t.to ? 'Transfer' : 'Uncategorised'))}</small></span><span class="${t.amount < 0 ? '' : 'pos'}">${fmt(t.amount)}</span></a><button data-act="lookDone" data-id="${t.id}">Done</button></li>`).join('') || '<li class="empty">Nothing to look at.</li>'}</ul>
      ${xs.length > 1 ? '<button class="wide" data-act="lookAll">Mark all done</button>' : ''}`;
  };
  const unlook = (ids) => api.store.apply(...L().transactions.filter((t) => ids.includes(t.id)).map((t) => { const u = { ...t }; delete u.look; return { type: 'upsertTxn', txn: u }; }));
  actions.lookOpen = (el, e) => { e?.preventDefault?.(); api.openTxn(el.dataset.id); };
  actions.lookDone = (el) => unlook([el.dataset.id]);
  actions.lookAll = () => unlook(looks().map((t) => t.id));
}
