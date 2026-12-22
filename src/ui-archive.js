// Archives: separate, read-only ledgers (for example old Quicken history) kept in
// OneDrive › Apps › Finance › Archives. Not linked to your current accounts; searchable.
import {
  fmt, fmtDate, todayISO, parseMoney, accountById, categoryName, currencyOf, registerFor, searchTransactions, normalize, ACCOUNT_TYPES,
} from './ledger.js';
import { valueOf } from './invest.js';
import { buildExport } from './excel.js';

export function installArchive(api) {
  const { esc, $, $$, actions, views } = api;
  const cache = new Map(); // file -> ledger | 'loading' | {error}
  let list = null;
  const enc = encodeURIComponent;

  api.archiveSaved = (file) => { cache.delete(file); list = null; };

  function load(file) {
    const c = cache.get(file);
    if (c) return c;
    cache.set(file, 'loading');
    api.store.storage.download(`Archives/${file}`).then((t) => { cache.set(file, normalize(JSON.parse(t))); api.render(); })
      .catch((e) => { cache.set(file, { error: e.message }); api.render(); });
    return 'loading';
  }
  const title = (A, file) => A?.settings?.archive?.name || file.replace(/\.json$/, '');
  const head = (back, label) => `<header><a href="${back}" class="back">‹ ${label}</a><a class="link" href="#/help/archives">Help</a></header>`;

  views.archives = () => {
    if (!list) {
      list = 'loading';
      api.store.storage.list('Archives').then((x) => { list = x.filter((f) => f.name.endsWith('.json')).sort((a, b) => a.name.localeCompare(b.name)); api.render(); })
        .catch((e) => { list = { error: e.message }; api.render(); });
    }
    const body = list === 'loading' ? '<p class="pad small">Loading…</p>' : list.error ? `<p class="pad warn">${esc(list.error)}</p>`
      : `<ul class="list">${list.map((f) => `<li><a class="row" href="#/archive/${enc(f.name)}"><span class="p"><b>${esc(f.name.replace(/\.json$/, ''))}</b><small>${fmtDate(f.modified.slice(0, 10))} · ${Math.max(1, Math.round(f.size / 1024))} KB</small></span><span class="chev">›</span></a></li>`).join('') || '<li class="empty">No archives yet</li>'}</ul>`;
    return `${head('#/more', 'More')}<h1 class="pad">Archives</h1>
      <section class="card"><p class="small">An archive is a separate, read-only copy of old records, such as your Quicken history, kept apart from your current accounts so it doesn't change any balances or reports. You can browse and search it at any time.</p>
        <p class="small">To create one, use <a href="#/qif">More › Import Quicken history</a> and choose <b>Save as a separate archive</b>.</p></section>${body}`;
  };

  views.archive = (file, rest = []) => {
    const A = load(file);
    const back = (r) => head(r, 'Archives');
    if (A === 'loading') return `${back('#/archives')}<p class="pad small">Opening archive…</p>`;
    if (A.error) return `${back('#/archives')}<p class="pad warn">${esc(A.error)}</p>`;
    const name = title(A, file);
    if (rest[0] === 'acct') return accountView(A, file, rest[1]);
    const dates = A.transactions.map((t) => t.date).sort();
    const today = todayISO();
    return `${back('#/archives')}<h1 class="pad">${esc(name)}</h1>
      <section class="card archive-meta">
        <div class="stat-row"><div><span>Covers</span><b>${dates.length ? `${fmtDate(dates[0])} to ${fmtDate(dates[dates.length - 1])}` : '—'}</b></div><div><span>Transactions</span><b>${A.transactions.length.toLocaleString('en-GB')}</b></div></div>
        ${A.settings?.archive?.source ? `<p class="foot">Imported from ${esc(A.settings.archive.source)} on ${fmtDate(A.settings.archive.created || today)}. Read-only.</p>` : ''}
      </section>
      ${searchForm(file)}
      <div id="arch-results">${searchResults(A, file)}</div>
      <div class="period-head"><h2>Accounts</h2><span>Balance at the end</span></div>
      <ul class="list">${A.accounts.map((a) => `<li><a class="row" href="#/archive/${enc(file)}/acct/${a.id}"><span class="p"><b>${esc(a.name)}</b><small>${ACCOUNT_TYPES[a.type] || ''}</small></span><span class="amt">${fmt(valueOf(A, a.id), currencyOf(A, a.id))}</span></a></li>`).join('')}</ul>
      <div class="btn-row pad"><button data-act="archExport" data-f="${esc(file)}">Export to Excel</button><button class="danger" data-act="archDelete" data-f="${esc(file)}">Delete archive</button></div>`;
  };

  // ---- search inside an archive
  const sKey = (file) => 'arch-search:' + file;
  const sGet = (file) => { try { return JSON.parse(sessionStorage.getItem(sKey(file))) || {}; } catch { return {}; } };
  function searchForm(file) {
    const st = sGet(file), A = cache.get(file);
    return `<form class="card search-form" data-act="noop" autocomplete="off">
      <input class="search" type="search" placeholder="Search payee, memo, category or amount" value="${esc(st.text || '')}" data-act="archS" data-f="text" data-file="${esc(file)}">
      <div class="grid">
        <label><span>Account</span><select data-act="archS" data-f="account" data-file="${esc(file)}"><option value="">All accounts</option>${A.accounts.map((a) => `<option value="${a.id}" ${st.account === a.id ? 'selected' : ''}>${esc(a.name)}</option>`).join('')}</select></label>
        <label><span>Category</span><select data-act="archS" data-f="category" data-file="${esc(file)}"><option value="">Any category</option>${A.categories.map((c) => `<option value="${c.id}" ${st.category === c.id ? 'selected' : ''}>${esc(c.name)}</option>`).join('')}</select></label>
        <label><span>From</span><input type="date" value="${esc(st.from || '')}" data-act="archS" data-f="from" data-file="${esc(file)}"></label>
        <label><span>To</span><input type="date" value="${esc(st.to || '')}" data-act="archS" data-f="to" data-file="${esc(file)}"></label>
        <label class="amt-range"><span>Amount between</span><span class="pair"><input inputmode="decimal" placeholder="Min" value="${esc(st.min || '')}" data-act="archS" data-f="min" data-file="${esc(file)}"><input inputmode="decimal" placeholder="Max" value="${esc(st.max || '')}" data-act="archS" data-f="max" data-file="${esc(file)}"></span></label>
      </div></form>`;
  }
  function searchResults(A, file) {
    const st = sGet(file);
    const active = st.text || st.account || st.category || st.from || st.to || st.min || st.max;
    if (!active) return '';
    const res = searchTransactions(A, { text: st.text, account: st.account || '', category: st.category || '', from: st.from || '', to: st.to || '', kind: 'all',
      min: st.min ? parseMoney(st.min) : null, max: st.max ? parseMoney(st.max) : null });
    return `<div class="res-head"><b>${res.length.toLocaleString('en-GB')} transaction${res.length === 1 ? '' : 's'}</b></div>
      ${res.length ? `<ul class="list reg">${res.slice(0, 300).map((r) => row(A, r.txn, r.amount, r.account)).join('')}</ul>${res.length > 300 ? '<p class="pad small">Showing the latest 300. Narrow the search to see others.</p>' : ''}` : '<div class="empty"><p>Nothing matches.</p></div>'}`;
  }
  actions.archS = (el) => {
    const file = el.dataset.file;
    clearTimeout(actions._as);
    actions._as = setTimeout(() => {
      sessionStorage.setItem(sKey(file), JSON.stringify({ ...sGet(file), [el.dataset.f]: el.value }));
      const box = $('#arch-results'); if (box) { box.innerHTML = searchResults(cache.get(file), file); api.bind(box); }
    }, el.tagName === 'SELECT' || el.type === 'date' ? 0 : 300);
  };

  function row(A, t, amount, acctId) {
    const other = t.to ? (acctId === t.account ? t.to : t.account) : null;
    const label = other ? `${amount < 0 ? '→' : '←'} ${esc(accountById(A, other)?.name || '?')}` : t.splits?.length ? 'Split' : esc(categoryName(A, t.category) || '');
    return `<li><div class="row txn"><span class="d">${fmtDate(t.date)}</span>
      <span class="p"><b>${esc(t.payee || (other ? 'Transfer' : '—'))}</b><small>${esc(accountById(A, acctId)?.name || '')} · ${label}${t.memo ? ' · ' + esc(t.memo) : ''}</small></span>
      <span class="a"><b class="${amount < 0 ? 'neg' : 'pos'}">${fmt(amount, currencyOf(A, acctId))}</b></span></div></li>`;
  }

  function accountView(A, file, id) {
    const a = accountById(A, id);
    if (!a) return `${head('#/archive/' + enc(file), 'Archive')}<p class="pad">Not found.</p>`;
    const rows = registerFor(A, id).reverse();
    const years = new Map();
    for (const r of rows) { const y = r.txn.date.slice(0, 4); (years.get(y) || years.set(y, []).get(y)).push(r); }
    const cur = currencyOf(A, id);
    return `${head('#/archive/' + enc(file), title(A, file))}
      <section class="reg-head card"><div class="reg-title"><div><h1>${esc(a.name)}</h1><div class="sub">Archive · read-only</div></div></div>
        <div class="bal">${fmt(valueOf(A, id), cur)}</div><div class="sub">Balance at the end of the archive</div></section>
      ${[...years.entries()].map(([y, list], i) => `<details class="arch-year" ${i === 0 ? 'open' : ''}><summary><span class="pm" aria-hidden="true"></span><b>${y}</b><small>${list.length} transactions · year-end ${fmt(list[0].balance, cur)}</small></summary>
        <ul class="list reg">${list.map((r) => `<li><div class="row txn"><span class="d">${fmtDate(r.txn.date)}</span><span class="p"><b>${esc(r.txn.payee || (r.other ? 'Transfer' : '—'))}</b><small>${r.other ? `${r.amount < 0 ? '→' : '←'} ${esc(accountById(A, r.other)?.name || '')}` : esc(categoryName(A, r.txn.category) || (r.txn.splits ? 'Split' : ''))}${r.txn.memo ? ' · ' + esc(r.txn.memo) : ''}</small></span>
          <span class="a"><b class="${r.amount < 0 ? 'neg' : 'pos'}">${fmt(r.amount, cur)}</b><small>${fmt(r.balance, cur)}</small></span></div></li>`).join('')}</ul></details>`).join('')}
      <ul class="list reg"><li class="row opening"><span>Opening balance</span><span class="amt">${fmt(a.opening || 0, cur)}</span></li></ul>`;
  }

  actions.archExport = async (el) => {
    const file = el.dataset.f, A = cache.get(file);
    try {
      const ExcelJS = await api.loadExcelJS();
      const buf = await buildExport(ExcelJS, A, todayISO()).xlsx.writeBuffer();
      const blob = new Blob([buf], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' });
      const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = file.replace(/\.json$/, '') + '.xlsx'; a.click();
      setTimeout(() => URL.revokeObjectURL(a.href), 5000);
    } catch (e) { alert('Export failed: ' + e.message); }
  };
  actions.archDelete = async (el) => {
    const file = el.dataset.f;
    const typed = prompt(`Delete the archive “${file.replace(/\.json$/, '')}”? Your current accounts aren't affected. It can be recovered from the OneDrive recycle bin for a while.\n\nType DELETE to confirm.`);
    if ((typed || '').trim().toUpperCase() !== 'DELETE') return;
    try { await api.store.storage.remove(`Archives/${file}`); cache.delete(file); list = null; location.hash = '#/archives'; } catch (e) { alert(e.message); }
  };

  api.moreItems.push({ html: () => `<li><a class="row" href="#/archives"><span>Archives</span><span>›</span></a></li>` });
}
