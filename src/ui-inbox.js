// Statement Inbox: drop bank statement files into OneDrive › Apps › Finance › Inbox from any device,
// and the app offers to import them, guessing the account. Imported files move to Inbox/Imported.
import { fmtDate, todayISO, accountById } from './ledger.js';

const TEXT = /\.(csv|ofx|qfx|txt|tsv)$/i, IMAGE = /\.(png|jpe?g|heic|heif|webp)$/i, PDF = /\.pdf$/i;

export function installInbox(api) {
  const { esc, actions, views } = api;
  const L = () => api.L;
  const storage = () => api.store.storage;
  let state = { files: null, at: 0, error: null, busy: null, guesses: {}, picked: new Set(), strong: new Set() };

  async function refresh(force = false) {
    if (!storage()?.list) return;
    if (!force && Date.now() - state.at < 90000) return;
    state.at = Date.now();
    try {
      const all = await storage().list('Inbox');
      state.files = all.filter((f) => !f.isFolder && !f.name.startsWith('.') && !/^readme/i.test(f.name)).sort((a, b) => (a.modified < b.modified ? -1 : 1));
      state.error = null;
      // guess an account for each from its name alone (the contents are read when importing)
      for (const f of state.files) if (!state.guesses[f.name]) state.guesses[f.name] = guessFromName(f.name);
    } catch (e) { state.error = e.message || String(e); }
    api.render();
  }
  const words = (s) => String(s || '').toLowerCase().split(/[^a-z0-9]+/).filter((w) => w.length > 2 && !['account', 'the', 'bank', 'statement', 'csv', 'ofx', 'export', 'transactions'].includes(w));
  function guessFromName(name) {
    const l = L(), n = name.toLowerCase(), digits = n.replace(/\D/g, ' ');
    const open = l.accounts.filter((a) => !a.closed);
    const by4 = open.find((a) => a.number && digits.includes(String(a.number).replace(/\D/g, '').slice(-4)));
    if (by4) { state.strong.add(name); return by4.id; }
    let best = null, score = 0;
    for (const a of open) {
      const s = [...new Set([...words(a.name), ...words(a.institution)])].filter((w) => n.includes(w)).length;
      if (s > score) { score = s; best = a.id; }
    }
    return best;
  }
  function guessFromClues(clues) {
    const l = L(), known = l.settings?.inboxAccounts?.[clues.key];
    if (known && accountById(l, known)) return known;
    if (clues.acctId) {
      const last4 = clues.acctId.replace(/\D/g, '').slice(-4);
      const a = l.accounts.find((x) => !x.closed && x.number && String(x.number).replace(/\D/g, '').endsWith(last4));
      if (a) return a.id;
    }
    return null;
  }

  api.inboxCount = () => state.files?.length || 0;
  api.bootHooks.push(async () => {
    try { await storage()?.ensureSubfolder?.('Inbox'); } catch { /* offline */ }
    refresh(true);
  });
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') refresh(); });

  api.notices.push(() => {
    const n = state.files?.length || 0;
    if (!n || location.hash.startsWith('#/inbox') || api.bankBusy?.()) return '';
    return `<a class="notice" href="#/inbox"><b>${n} statement${n === 1 ? '' : 's'} in your Inbox</b><span>Import</span></a>`;
  });

  views.inbox = () => {
    const l = L(), open = l.accounts.filter((a) => !a.closed);
    if (state.files === null && !state.error) refresh(true);
    const files = state.files || [];
    const opts = (sel) => `<option value="">Choose an account…</option>${open.map((a) => `<option value="${a.id}" ${a.id === sel ? 'selected' : ''}>${esc(a.name)}</option>`).join('')}`;
    return `<header><a href="#/data" class="back">‹ Data in and out</a><a class="link" href="#/help/bank-import">Help</a></header>
      <h1 class="pad">Statement Inbox</h1>
      <section class="card"><p>Save statements from your bank into <b>OneDrive › Apps › Finance › Inbox</b>, on any device, and import them here in a couple of taps.</p>
        <p class="small">CSV, OFX, QFX and PDF statements, and screenshots, work, including pension statements, which update the pot's value. The account is recognised from the file name or the account number in it, and remembered after the first time. Imported files are moved to Inbox › Imported.</p></section>
      ${state.error ? `<p class="pad notice-inline">Couldn't check the Inbox: ${esc(state.error)}</p>` : ''}
      ${state.files === null && !state.error ? '<p class="pad small">Checking your Inbox…</p>'
        : files.length ? `<ul class="list inbox-list">${files.map((f) => {
          const kind = TEXT.test(f.name) ? 'file' : IMAGE.test(f.name) ? 'image' : PDF.test(f.name) ? 'pdf' : 'other';
          const busy = state.busy === f.name;
          return `<li class="inbox-row"><div class="ib-top"><span class="p"><b>${esc(f.name)}</b><small>${fmtDate(f.modified.slice(0, 10))} · ${Math.max(1, Math.round(f.size / 1024))} KB${kind === 'image' ? ' · screenshot, read on this device' : kind === 'pdf' ? ' · PDF, read on this device' : ''}</small></span></div>
            ${kind === 'other' ? `<p class="small">This kind of file can't be read. <button class="link" data-act="inboxRemove" data-n="${esc(f.name)}">Remove</button></p>`
            : `<div class="ib-go"><select data-on="change" data-act="inboxPick" data-n="${esc(f.name)}" aria-label="Account for ${esc(f.name)}">${opts(state.guesses[f.name])}</select>
              <button class="primary" data-act="inboxImport" data-n="${esc(f.name)}" ${busy ? 'disabled' : ''}>${busy ? 'Opening…' : 'Import'}</button>
              <button class="link" data-act="inboxRemove" data-n="${esc(f.name)}" aria-label="Remove ${esc(f.name)}">Remove</button></div>`}</li>`;
        }).join('')}</ul>`
        : api.emptyState('Nothing waiting. Statements you save to the Inbox in OneDrive appear here, and a note shows on Accounts.', 'Check again', 'data-act="inboxRefresh"')}
      <div class="buttons pad"><button data-act="inboxRefresh">Check again</button></div>
      <section class="card"><h2>Getting statements there</h2>
        <ul class="tips"><li><b>iPhone and iPad</b><span>In your banking app or Safari, export or download the statement, tap Share, then Save to Files › OneDrive › Apps › Finance › Inbox.</span></li>
          <li><b>Windows</b><span>Save the download straight into OneDrive\\Apps\\Finance\\Inbox, or drag it there in File Explorer.</span></li>
          <li><b>Screenshots</b><span>Save them to the same folder; they're read on your device, and lines that overlap between screenshots are only imported once.</span></li></ul></section>`;
  };
  actions.inboxRefresh = () => { state.files = null; refresh(true); };
  actions.inboxPick = (el) => { state.guesses[el.dataset.n] = el.value || null; state.picked.add(el.dataset.n); };
  actions.inboxImport = async (el) => {
    const name = el.dataset.n;
    if (api.bankBusy?.()) { alert('Finish or cancel the import already open first.'); location.hash = '#/bank'; return; }
    state.busy = name; api.render();
    try {
      const blob = await storage().downloadBlob('Inbox/' + name);
      const file = new File([blob], name, { type: blob.type || '' });
      if (IMAGE.test(name) || PDF.test(name)) {
        const acct = state.guesses[name], a = acct ? accountById(L(), acct) : null;
        // a pension's statement updates its value; with no account chosen, a PDF that reads like one does too
        if (a?.type === 'pension') { await api.penImportStart(file, acct, { inbox: name }); return; }
        if (!acct && PDF.test(name) && api.readText) {
          const text = await api.readText(file);
          if (api.looksLikePension(text)) { await api.penImportStart(file, null, { inbox: name }); return; }
        }
        if (!acct) { alert('Choose the account first.'); return; }
        if (PDF.test(name)) await api.bankStartPdf(file, acct, { inbox: name }); else await api.bankStartImages([file], acct, { inbox: name });
        return;
      }
      const text = await api.decodeFile(file);
      const clues = api.statementClues(text);
      // your choice first, then an account number in the file name, then what was used for this format before
      const acct = state.picked.has(name) || state.strong.has(name) ? state.guesses[name] : guessFromClues(clues) || state.guesses[name];
      if (!acct) { state.guesses[name] = null; alert('Choose which account this statement is for.'); return; }
      state.guesses[name] = acct;
      // remember the account for this bank's format or account number, so next time it's picked automatically
      if (clues.key) api.store.apply({ type: 'setSettings', settings: { inboxAccounts: { ...(L().settings?.inboxAccounts || {}), [clues.key]: acct } }, noUndo: true, noAudit: true });
      api.bankStartText(text, acct, { inbox: name });
    } catch (e) { alert("Couldn't open that file: " + (e.message || e)); } finally { state.busy = null; }
  };
  actions.inboxRemove = async (el) => {
    const name = el.dataset.n;
    if (!confirm(`Remove ${name} from the Inbox without importing it? It's deleted from OneDrive (you can get it back from the OneDrive recycle bin).`)) return;
    try { await storage().remove('Inbox/' + name); } catch (e) { alert(e.message || e); }
    refresh(true);
  };
  // after an import from the Inbox: file it away, then back to the Inbox if more are waiting
  api.inboxDone = async (name, acct, to = null) => {
    try { await storage().move('Inbox/' + name, 'Inbox/Imported', `${todayISO()} ${name}`); } catch (e) { api.toast("Imported, but couldn't move the file: " + (e.message || e)); }
    await refresh(true);
    location.hash = state.files?.length ? '#/inbox' : to || '#/acct/' + acct;
  };
}
