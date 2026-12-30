// More › Records › Documents (#/docs): policies, statements, the will and other papers, kept in
// OneDrive › Apps › Finance › Documents. Each can be linked to an account and given a renewal date,
// shown on screen only (no notifications). Payslips stay in Pay records.
import { uid, fmtDate, todayISO, accountById } from './ledger.js';

export const DOC_GROUPS = ['Pensions', 'Insurance', 'Property and legal', 'Tax', 'Banking and savings', 'Health and care', 'Other'];
const FOLDER = 'Documents';
const safe = (s) => String(s || 'Document').replace(/[^\p{L}\p{N} ._-]+/gu, ' ').replace(/\s+/g, ' ').trim().slice(0, 80) || 'Document';
const days = (iso, today) => Math.round((Date.parse(iso) - Date.parse(today)) / 86400000);

export function installDocs(api) {
  const { esc, actions, views } = api;
  const L = () => api.L;
  const docs = () => L().settings?.docs || [];
  const save = (list) => api.store.apply({ type: 'setSettings', settings: { docs: list } });
  const renewTag = (d, today) => {
    if (!d.renew) return '';
    const n = days(d.renew, today);
    const cls = n < 0 ? 'neg' : n <= 60 ? 'warn' : '';
    return `<i class="chip ${cls}">${n < 0 ? `renewal passed ${fmtDate(d.renew)}` : n <= 60 ? `renews in ${n} day${n === 1 ? '' : 's'}` : `renews ${fmtDate(d.renew).replace(/^\d+ /, '')}`}</i>`;
  };
  const sub = (d) => [d.account ? `Linked to ${esc(accountById(L(), d.account)?.name || 'an account')}` : '', d.date ? fmtDate(d.date) : '', d.note ? esc(d.note) : ''].filter(Boolean).join(' · ');
  const rowHtml = (d, today) => `<li><a href="#" class="row" data-act="docOpen" data-id="${d.id}"><span class="p"><b>${esc(d.name)}</b><small>${sub(d) || esc(d.file?.name || '')}</small></span>${renewTag(d, today)}</a></li>`;

  views.docs = () => {
    const today = todayISO(), q = (sessionStorage.getItem('docQ') || '').toLowerCase();
    const list = docs().filter((d) => !q || [d.name, d.note, d.group, d.file?.name, accountById(L(), d.account)?.name].join(' ').toLowerCase().includes(q));
    const soon = docs().filter((d) => d.renew && days(d.renew, today) <= 60).sort((a, b) => a.renew.localeCompare(b.renew));
    const groups = DOC_GROUPS.map((g) => [g, list.filter((d) => (d.group || 'Other') === g).sort((a, b) => (b.date || '').localeCompare(a.date || ''))]).filter(([, xs]) => xs.length);
    return `<header><a href="#/more" class="back">‹ More</a><a class="link" href="#/help/docs">Help</a></header><h1 class="pad">Documents</h1>
      <p class="pad al-sub">Kept in OneDrive › Apps › Finance › Documents</p>
      ${docs().length > 4 ? `<label class="pad doc-search al-first"><input type="search" data-on="input" data-act="docQ" value="${esc(q)}" placeholder="Search documents" aria-label="Search documents"></label>` : ''}
      ${soon.length && !q ? `<section class="card doc-card ${docs().length > 4 ? '' : 'al-first'}"><h2>Renewals coming up</h2><ul class="list">${soon.map((d) => rowHtml(d, today)).join('')}</ul></section>` : ''}
      ${groups.map(([g, xs]) => `<h2 class="pad ip-h">${esc(g)}</h2><section class="card doc-card"><ul class="list">${xs.map((d) => rowHtml(d, today)).join('')}</ul></section>`).join('') || `<section class="card ${soon.length ? '' : 'al-first'}"><p class="small">${q ? 'No documents match.' : 'Nothing here yet. Add a policy, a statement, your will or anything else to keep with your finances.'}</p></section>`}
      <div class="btn-row doc-add"><label class="btn primary">Add a document<input type="file" accept="application/pdf,image/*,.doc,.docx,.xls,.xlsx,.txt" data-on="change" data-act="docFile" hidden></label>
        <label class="btn">Scan with camera<input type="file" accept="image/*" capture="environment" data-on="change" data-act="docFile" hidden></label></div>
      <p class="foot pad">Each document can be linked to an account, so a pension statement shows on its pension too. Renewal dates show here and on the account only: no notifications. Your payslips stay in Pay records.</p>`;
  };
  actions.docQ = (el) => { sessionStorage.setItem('docQ', el.value); const pos = el.selectionStart; api.render(); const n = document.querySelector('[data-act=docQ]'); if (n) { n.focus(); try { n.setSelectionRange(pos, pos); } catch { /* not text */ } } };

  // the details form, for a new file or an existing document
  const form = (d, file) => {
    const isNew = !docs().some((x) => x.id === d.id);
    const accts = L().accounts.filter((a) => !a.closed || a.id === d.account);
    const wrap = api.modal(isNew ? 'Add a document' : 'Document', `<form class="form">
      ${file ? `<p class="small">${esc(file.name)} · ${Math.max(1, Math.round(file.size / 1024))} KB</p>` : d.file ? `<button type="button" class="wide" data-open>Open ${esc(d.file.name)}</button>` : ''}
      <label><span>Name</span><input name="name" required value="${esc(d.name || '')}"></label>
      <label><span>Group</span><select name="group">${DOC_GROUPS.map((g) => `<option ${g === (d.group || 'Other') ? 'selected' : ''}>${g}</option>`).join('')}</select></label>
      <label><span>Linked to</span><select name="account"><option value="">No account</option>${accts.map((a) => `<option value="${a.id}" ${a.id === d.account ? 'selected' : ''}>${esc(a.name)}</option>`).join('')}</select></label>
      <div class="two"><label><span>Dated</span><input type="date" name="date" value="${d.date || ''}"></label><label><span>Renews (optional)</span><input type="date" name="renew" value="${d.renew || ''}"></label></div>
      <label><span>Note (optional)</span><input name="note" value="${esc(d.note || '')}" placeholder="e.g. original with the solicitor"></label>
      ${isNew ? '' : `<label class="btn wide">Replace the file<input type="file" name="replace" accept="application/pdf,image/*,.doc,.docx,.xls,.xlsx,.txt" hidden></label>`}
      <div class="buttons">${isNew ? '' : '<button type="button" class="danger" data-del>Delete</button>'}<button class="primary">Save</button></div></form>`);
    const f = wrap.querySelector('form');
    wrap.querySelector('[data-open]')?.addEventListener('click', () => api.viewAttachment(d.file));
    wrap.querySelector('[data-del]')?.addEventListener('click', async () => {
      if (!confirm(`Delete ${d.name}? The file is removed from OneDrive too.`)) return;
      if (d.file?.path) { try { await api.store.storage.remove(d.file.path); } catch { /* already gone */ } }
      save(docs().filter((x) => x.id !== d.id)); api.closeModal(); api.toast('Deleted');
    });
    f.addEventListener('submit', async (e) => {
      e.preventDefault();
      const up = file || f.replace?.files?.[0];
      const rec = { ...d, name: f.name.value.trim() || 'Document', group: f.group.value, account: f.account.value || null, date: f.date.value || null, renew: f.renew.value || null, note: f.note.value.trim() || null };
      if (up) {
        const ext = (up.name.match(/\.[a-z0-9]{1,5}$/i) || [''])[0].toLowerCase() || (up.type === 'application/pdf' ? '.pdf' : up.type.startsWith('image/') ? '.jpg' : '');
        const path = `${FOLDER}/${safe(rec.group)}/${safe(rec.name)} ${rec.id.slice(-4)}${ext}`;
        const btn = f.querySelector('button.primary'); btn.disabled = true; btn.textContent = 'Saving to OneDrive…';
        try { await api.store.storage.upload(path, up); }
        catch (err) { btn.disabled = false; btn.textContent = 'Save'; alert(`Couldn't save it to OneDrive: ${err.message || err}`); return; }
        if (d.file?.path && d.file.path !== path) { try { await api.store.storage.remove(d.file.path); } catch { /* already gone */ } }
        rec.file = { name: up.name || `${safe(rec.name)}${ext}`, path, type: up.type || '', size: up.size };
      }
      const list = docs().filter((x) => x.id !== rec.id);
      save([...list, rec]); api.closeModal(); api.toast(isNew ? 'Saved to Documents' : 'Saved');
    });
  };
  actions.docFile = (el) => {
    const file = el.files?.[0]; el.value = '';
    if (!file) return;
    const guess = file.name.replace(/\.[^.]+$/, '').replace(/[_-]+/g, ' ').trim();
    form({ id: uid('doc'), name: /^(img|image|scan|photo)\s?\d*/i.test(guess) ? '' : guess, date: todayISO() }, file);
  };
  actions.docOpen = (el, e) => { e?.preventDefault?.(); const d = docs().find((x) => x.id === el.dataset.id); if (d) form(d, null); };

  // linked documents on an account, and on a pension
  const linked = (id) => {
    const xs = docs().filter((d) => d.account === id);
    if (!xs.length) return '';
    const today = todayISO();
    return `<section class="card panel doc-card"><div class="gl-head"><h2>Documents</h2><a class="link" href="#/docs">All</a></div><ul class="list">${xs.map((d) => rowHtml(d, today)).join('')}</ul></section>`;
  };
  api.accountPanels.push((a) => (a.type === 'pension' ? '' : linked(a.id)));
  const pensionView = views.pension;
  if (pensionView) views.pension = (id) => pensionView(id) + linked(id);
  api.docsFor = linked;
}
