// Tidying up: payees (rename, merge, forget), merging categories, calendar reminders.
import { fmt, fmtDate, todayISO, categoryName } from './ledger.js';
import { buildICS } from './ics.js';
import { BRAND } from './brand.js';

export function installTidy(api) {
  const { esc, $, actions, views } = api;
  const L = () => api.L;

  // ---------------- payees
  views.payees = () => {
    const l = L();
    const q = (sessionStorage.getItem('payeeQ') || '').toLowerCase();
    const map = new Map();
    for (const t of l.transactions) {
      const n = (t.payee || '').trim();
      if (!n) continue;
      const r = map.get(n) || { name: n, count: 0, last: '', total: 0 };
      r.count++; r.total += t.amount; if (t.date > r.last) r.last = t.date;
      map.set(n, r);
    }
    for (const p of l.payees) if (!map.has(p.name)) map.set(p.name, { name: p.name, count: 0, last: '', total: 0 });
    let list = [...map.values()].sort((a, b) => a.name.localeCompare(b.name));
    if (q) list = list.filter((p) => p.name.toLowerCase().includes(q));
    return `<header><a href="#/more" class="back">‹ More</a><a class="link" href="#/help/tidy">Help</a></header>
      <h1 class="pad">Payees</h1>
      <section class="card"><p class="small">Tap a payee to rename it everywhere, merge it into another, see its transactions, or forget it so it stops being suggested. To merge, rename it to the other payee's exact name.</p>
        <input class="search" type="search" placeholder="Find a payee" value="${esc(q)}" data-act="payeeQ"></section>
      <ul class="list">${list.slice(0, 500).map((p) => `<li><a href="#" class="row" data-act="payeeEdit" data-n="${esc(p.name)}"><span class="p"><b>${esc(p.name)}</b><small>${p.count ? `${p.count} transaction${p.count === 1 ? '' : 's'} · last ${fmtDate(p.last)}` : 'Remembered, not used'}</small></span><span class="chev">›</span></a></li>`).join('') || '<li class="empty">No payees</li>'}</ul>
      <p class="pad small">${list.length} payees${list.length > 500 ? ', showing the first 500; type to find others' : ''}.</p>`;
  };
  actions.payeeQ = (el) => { sessionStorage.setItem('payeeQ', el.value); clearTimeout(actions._pq); actions._pq = setTimeout(() => { api.render(); const i = $('[data-act=payeeQ]'); i.focus(); i.setSelectionRange(i.value.length, i.value.length); }, 300); };
  actions.payeeEdit = (el) => {
    const name = el.dataset.n, l = L();
    const others = [...new Set(l.transactions.map((t) => (t.payee || '').trim()).filter((x) => x && x !== name))].sort();
    const remembered = l.payees.find((p) => p.name === name);
    const wrap = api.modal('Payee', `<form class="form">
      <label><span>Name</span><input name="name" list="payee-names" value="${esc(name)}" required></label>
      <datalist id="payee-names">${others.slice(0, 800).map((n) => `<option value="${esc(n)}">`).join('')}</datalist>
      <p class="hint">Changes this name on every transaction. Choose an existing name to merge the two.</p>
      ${remembered ? `<p class="small">Suggests: ${remembered.kind === 'transfer' ? 'a transfer' : esc(categoryName(l, remembered.category) || 'no category')}, ${fmt(remembered.amount)}</p>` : ''}
      <div class="buttons"><button type="button" data-show>Show transactions</button>${remembered ? '<button type="button" data-forget>Forget</button>' : ''}<button class="primary">Save</button></div></form>`);
    const form = $('form', wrap);
    $('[data-show]', form).addEventListener('click', () => { sessionStorage.setItem('search', JSON.stringify({ preset: 'any', kind: 'all', text: name })); api.closeModal(); location.hash = '#/search'; });
    $('[data-forget]', form)?.addEventListener('click', () => { api.store.apply({ type: 'forgetPayee', name }); api.closeModal(); api.toast('Forgotten'); });
    form.addEventListener('submit', (e) => {
      e.preventDefault();
      const to = form.name.value.trim();
      if (!to || to === name) { api.closeModal(); return; }
      const merge = others.includes(to);
      if (merge && !confirm(`Merge “${name}” into “${to}”? All its transactions will use “${to}”.`)) return;
      api.store.apply({ type: 'renamePayee', from: name, to });
      api.closeModal(); api.toast(merge ? 'Merged' : 'Renamed');
    });
  };
  api.moreItems.push({ html: () => `<li><a class="row" href="#/payees"><span>Payees</span><span>›</span></a></li>` });

  // ---------------- merge categories (button in the category editor)
  api.mergeCategory = (c) => {
    const l = L();
    const wrap = api.modal('Merge category', `<form class="form"><p class="small">Every transaction, split, budget, rule and scheduled payment using “${esc(c.name)}” will use the category you choose instead, and “${esc(c.name)}” will be removed.</p>
      <label><span>Merge into</span><select name="into" required>${l.categories.filter((x) => x.id !== c.id).map((x) => `<option value="${x.id}">${esc(x.name)}</option>`).join('')}</select></label>
      <div class="buttons"><button class="primary">Merge</button></div></form>`);
    $('form', wrap).addEventListener('submit', (e) => {
      e.preventDefault();
      api.store.apply({ type: 'mergeCategory', from: c.id, into: e.target.into.value });
      api.closeModal(); api.toast('Merged');
    });
  };

  // ---------------- calendar reminders
  actions.calendarExport = async () => {
    const { text, count } = buildICS(L(), { name: BRAND.short });
    if (!count) { alert('There are no scheduled payments to add.'); return; }
    const blob = new Blob([text], { type: 'text/calendar' });
    let saved = false;
    try { await api.store.storage.upload('Scheduled payments.ics', blob); saved = !api.ctx.demo; } catch { /* still offer the download */ }
    const wrap = api.modal('Add to your calendar', `<div class="form">
      <p>${count} scheduled payment${count === 1 ? '' : 's'}, each repeating as it does here, with a reminder at 9am the day before.</p>
      <p class="small"><b>iPhone or iPad:</b> tap the button, then choose <b>Add All</b> and pick a calendar. A separate calendar, such as “Bills”, makes it easy to replace later.</p>
      <p class="small"><b>Outlook on Windows:</b> ${saved ? 'open <i>Scheduled payments.ics</i> from OneDrive › Apps › Finance' : 'download the file and open it'}, then choose to import it.</p>
      <p class="small">Calendars don't update themselves from a file, so if you change your scheduled payments, delete the old events and add the file again.</p>
      <button class="btn primary" data-dl>Download calendar file</button></div>`);
    $('[data-dl]', wrap).addEventListener('click', () => {
      const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = 'Scheduled payments.ics'; a.click();
      setTimeout(() => URL.revokeObjectURL(a.href), 10000);
    });
  };
}
