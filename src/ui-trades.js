// Investments › Import from your platform (#/trades): a platform's transaction history CSV, read on the
// device, previewed as trades, income and cash, then added to an investment account.
import { todayISO, fmt, fmtDate } from './ledger.js';
import { readFile, review, toOps, FIELDS, TABS, KIND_NAMES, PLATFORMS } from './tradeimport.js';

export function installTrades(api) {
  const { esc, actions, views } = api;
  const L = () => api.L;
  let st = null; // { name, text, account, file, tab, pick:Set, secFor:{row:id}, mapping }
  const accounts = () => L().accounts.filter((a) => !a.closed && ['investment', 'isa', 'pension'].includes(a.type));
  const saved = () => L().settings?.tradeCols || {};
  const uid = (p) => p + Math.random().toString(36).slice(2, 10) + Date.now().toString(36).slice(-4);
  const catFor = (() => { const made = new Map(); return (name, tax) => {
    const c = L().categories.find((x) => x.name.toLowerCase() === name.toLowerCase()) || made.get(name);
    if (c) return c.id;
    const n = { id: uid('c'), name, tax }; made.set(name, n); pendingCats.push({ type: 'upsertCategory', category: n }); return n.id;
  }; })();
  let pendingCats = [];
  const read = () => {
    st.file = readFile(L(), st.text, st.name, st.account, saved());
    st.pick = new Set(st.file.lines.filter((x) => x.status === 'new').map((x) => x.row));
    if (!st.tab || !st.file.lines.some((x) => TABS[st.tab].includes(x.kind))) st.tab = Object.keys(TABS).find((k) => st.file.lines.some((x) => TABS[k].includes(x.kind))) || 'trades';
  };
  const head = `<header><a href="#/shares" class="back">‹ Investments</a><a class="link" href="#/help/investments">Help</a></header><h1 class="pad">Import from your platform</h1>
    <p class="pad al-sub">Trades, dividends and cash from the transaction history you download from your platform</p>`;

  views.trades = () => {
    const A = accounts();
    if (!A.length) return `${head}<section class="card al-first"><p class="small">Add an investment, ISA or pension account first. The import adds to one of them.</p></section>`;
    const keep = sessionStorage.getItem('trAcct'), acct = st?.account || (A.some((a) => a.id === keep) ? keep : A[0].id);
    const pick = `<section class="card al-first form"><label><span>Add to</span><select data-on="change" data-act="trAcct">${A.map((a) => `<option value="${a.id}" ${a.id === acct ? 'selected' : ''}>${esc(a.name)}</option>`).join('')}</select></label>
      <label class="btn primary wide">${st ? 'Choose another file' : 'Choose a CSV file'}<input type="file" accept=".csv,text/csv,text/plain" data-on="change" data-act="trFile" hidden></label>
      <p class="small">Download it from your platform's transaction history or statements page, as CSV. ${PLATFORMS.slice(0, 4).map((p) => p[1]).join(', ')} and others work. It's read on this device; nothing is sent anywhere.</p></section>`;
    if (!st) return head + pick;
    const f = st.file;
    const plat = f.platform ? `<p class="pad small">${esc(f.platform.name)} · ${esc(st.name)}</p>` : `<p class="pad small">${esc(st.name)}</p>`;
    if (!f.ok || st.mapping) return head + pick + plat + mapForm(f);
    const lines = f.lines, tabLines = lines.filter((x) => TABS[st.tab].includes(x.kind));
    const count = (k) => lines.filter((x) => TABS[k].includes(x.kind)).length;
    const n = [...st.pick].length, news = lines.filter((x) => x.newSec && st.pick.has(x.row)), newSecs = new Set(news.map((x) => x.isin || x.sedol || x.ticker || x.name)).size;
    const secs = L().securities;
    const row = (x) => {
      const badge = x.status === 'have' ? '<span class="tr-b have">Already in</span>' : x.status === 'check' ? '<span class="tr-b check">Check</span>' : '<span class="tr-b new">New</span>';
      const what = ['buy', 'sell', 'reinvest'].includes(x.kind) ? `${KIND_NAMES[x.kind]} ${x.qty != null ? x.qty.toLocaleString('en-GB') : '?'}${x.price ? ` at £${x.price.toLocaleString('en-GB', { minimumFractionDigits: 2, maximumFractionDigits: 4 })}` : ''}${x.fees ? ` · charge ${fmt(x.fees)}` : ''}` : KIND_NAMES[x.kind];
      const sec = x.sec ? esc(x.sec.name) : x.newSec ? `${esc(x.name || x.ticker || x.isin)} <small class="tr-n">new share</small>` : esc(x.name || x.desc || '');
      const sign = ['buy', 'fee', 'cashOut'].includes(x.kind) ? -1 : x.kind === 'reinvest' ? 0 : 1;
      const fix = x.status === 'check' ? `<label class="tr-fix"><span>${!x.qty ? 'No number of shares on this line.' : 'Which share is this?'}</span>${x.qty ? `<select data-on="change" data-act="trSec" data-row="${x.row}"><option value="">Choose…</option>${secs.map((s) => `<option value="${s.id}">${esc(s.name)}</option>`).join('')}</select>` : ''}</label>` : '';
      return `<li class="tr-row"><label class="tr-l"><input type="checkbox" data-on="change" data-act="trTick" data-row="${x.row}" ${st.pick.has(x.row) ? 'checked' : ''} ${x.status === 'check' ? 'disabled' : ''}>
        <span class="p"><b>${sec}</b><small>${fmtDate(x.date)} · ${what}</small>${fix}</span>
        <span class="a"><b class="${sign < 0 ? '' : sign > 0 ? 'pos' : ''}">${sign ? fmt(sign * x.value) : fmt(x.value)}</b>${badge}</span></label></li>`;
    };
    const tabs = `<div class="seg small tr-tabs" role="tablist">${Object.keys(TABS).map((k) => `<button role="tab" aria-selected="${st.tab === k}" class="${st.tab === k ? 'on' : ''}" data-act="trTab" data-v="${k}">${{ trades: 'Trades', income: 'Income', cash: 'Cash' }[k]} ${count(k)}</button>`).join('')}</div>`;
    const have = lines.filter((x) => x.status === 'have').length, check = lines.filter((x) => x.status === 'check').length;
    return `${head}${pick}${plat}
      <p class="pad small">${lines.length} line${lines.length === 1 ? '' : 's'} read${have ? ` · ${have} already in` : ''}${check ? ` · ${check} to check` : ''} · <button class="link" data-act="trMap">Change columns</button></p>
      ${tabs}<ul class="list tr-list">${tabLines.map(row).join('') || '<li class="empty">Nothing of this kind in the file.</li>'}</ul>
      <div class="pad buttons"><button class="primary wide" data-act="trAdd" ${n ? '' : 'disabled'}>Add ${n} line${n === 1 ? '' : 's'}${newSecs ? ` and ${newSecs} new share${newSecs === 1 ? '' : 's'}` : ''}</button></div>
      <p class="foot pad">Shares are matched by ISIN, SEDOL or ticker, then by name; new ones are added with their code so prices can be fetched. "Already in" means a line of the same kind, the same number of shares or amount, within 4 days. Lines ticked are added; untick any you don't want.</p>`;
  };
  const mapForm = (f) => {
    const opts = (v) => `<option value="">Not in the file</option>${f.header.map((h, i) => `<option value="${i}" ${v === i ? 'selected' : ''}>${esc(h || `Column ${i + 1}`)}</option>`).join('')}`;
    return `<section class="card form"><h2>${f.ok ? 'Change columns' : 'Which column is which?'}</h2>
      <p class="small">${f.ok ? '' : 'The columns couldn\u2019t be worked out from their headings. '}Pick the column for each. A date and either an amount, money in and out, or shares and a price are needed. This is remembered for files laid out the same way.</p>
      <form class="tr-map">${Object.entries(FIELDS).map(([k, lab]) => `<label><span>${lab}</span><select name="${k}">${opts(f.cols[k])}</select></label>`).join('')}
      <div class="buttons">${st.mapping ? '<button type="button" data-act="trMapOff">Cancel</button>' : ''}<button class="primary" type="button" data-act="trMapSave">Read with these columns</button></div></form></section>`;
  };
  actions.trAcct = (el) => { sessionStorage.setItem('trAcct', el.value); if (st) { st.account = el.value; read(); } api.render(); };
  actions.trFile = async (el) => {
    const file = el.files?.[0]; if (!file) return;
    const text = await api.decodeFile(file);
    const acctSel = document.querySelector('[data-act="trAcct"]');
    st = { name: file.name, text, account: acctSel?.value || accounts()[0]?.id, tab: null };
    read(); api.render();
  };
  actions.trTab = (el) => { st.tab = el.dataset.v; api.render(); };
  actions.trTick = (el) => { const r = +el.dataset.row; if (el.checked) st.pick.add(r); else st.pick.delete(r); api.render(); };
  actions.trSec = (el) => {
    const x = st.file.lines.find((y) => y.row === +el.dataset.row); const s = L().securities.find((y) => y.id === el.value);
    if (!x || !s) return;
    x.sec = s; x.newSec = false;
    const again = review(L(), st.account, [x])[0]; x.status = again.status === 'check' ? 'new' : again.status;
    if (x.status === 'new') st.pick.add(x.row);
    api.render();
  };
  actions.trMap = () => { st.mapping = true; api.render(); };
  actions.trMapOff = () => { st.mapping = false; api.render(); };
  actions.trMapSave = () => {
    const form = document.querySelector('.tr-map'); const cols = {};
    for (const k of Object.keys(FIELDS)) { const v = form[k].value; if (v !== '') cols[k] = +v; }
    if (cols.date == null) { api.toast('Pick the date column'); return; }
    api.store.apply({ type: 'setSettings', settings: { tradeCols: { ...saved(), [st.file.sig]: cols } } });
    st.mapping = false; read();
    if (!st.file.ok) api.toast('No lines could be read with those columns');
    api.render();
  };
  actions.trAdd = () => {
    const chosen = st.file.lines.filter((x) => st.pick.has(x.row) && x.status !== 'check');
    if (!chosen.length) return;
    pendingCats = [];
    const ops = toOps(L(), st.account, chosen, { uid, catFor });
    api.store.apply(...pendingCats, ...ops);
    const n = ops.filter((o) => o.type === 'upsertTxn').length, s = ops.filter((o) => o.type === 'upsertSecurity').length;
    api.toast(`${n} line${n === 1 ? '' : 's'} added${s ? `, ${s} new share${s === 1 ? '' : 's'}` : ''}`);
    const acct = st.account; st = null;
    location.hash = `#/acct/${acct}`;
  };
}
