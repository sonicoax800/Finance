// More › Renewals (#/renewals): insurance, broadband, fixed rates and the like coming to an end.
// From renewal dates on Documents, maturity dates on accounts, and ones you add. A note on Accounts 30 days before.
import { uid, todayISO, fmt, fmtDate, parseMoney, accountById } from './ledger.js';
import { renewalsList, doneList, addMonths } from './renewals.js';

export function installRenewals(api) {
  const { esc, actions, views } = api;
  const L = () => api.L;
  const gbp = (p) => '£' + (p / 100).toLocaleString('en-GB', { minimumFractionDigits: p % 100 ? 2 : 0, maximumFractionDigits: 2 });
  const own = () => L().settings?.renewals || [];
  const saveOwn = (list) => api.store.apply({ type: 'setSettings', settings: { renewals: list } });
  const when = (r) => (r.days < 0 ? `passed ${-r.days} day${r.days === -1 ? '' : 's'} ago` : r.days === 0 ? 'today' : r.days <= 60 ? `in ${r.days} day${r.days === 1 ? '' : 's'}` : fmtDate(r.renew).replace(/ \d{4}$/, (y) => (y.trim() === todayISO().slice(0, 4) ? '' : y)));
  const change = (c) => {
    if (!c) return '';
    if (!c.prev) return '';
    const p = (c.cost - c.prev) / c.prev;
    if (Math.abs(p) < 0.01) return '<small class="rn-ch">Same as the time before</small>';
    return `<small class="rn-ch ${p > 0 ? 'neg' : 'pos'}">${p > 0 ? 'Up' : 'Down'} ${Math.round(Math.abs(p) * 100)}% on the time before (${gbp(c.prev)})</small>`;
  };
  const sub = (r) => [r.kind === 'account' ? 'Matures' : r.kind === 'doc' ? 'From Documents' : '', r.provider ? esc(r.provider) : ''].filter(Boolean).join(' · ');
  const row = (r) => `<li><button class="row rn-row" data-act="rnOpen" data-k="${r.key}"><span class="p"><b>${esc(r.name)}</b><small>${sub(r)}</small>${change(r.c)}</span>
    <span class="a"><b>${r.c ? `${gbp(r.c.cost)}<small> a ${r.c.per}</small>` : ''}</b><small class="${r.days < 0 ? 'neg' : r.days <= 30 ? 'rn-soon' : ''}">${when(r)}</small></span></button></li>`;
  const dueNow = () => renewalsList(L(), todayISO()).filter((r) => r.kind !== 'account' && r.days <= 30 && r.days >= -60);

  views.renewals = () => {
    const today = todayISO(), R = renewalsList(L(), today), D = doneList(L());
    const tab = sessionStorage.getItem('rnTab') === 'done' ? 'done' : 'soon';
    const passed = R.filter((r) => r.days < 0), soon = R.filter((r) => r.days >= 0 && r.days <= 60), later = R.filter((r) => r.days > 60);
    const grp = (t, xs) => (xs.length ? `<h2 class="pad ip-h">${t}</h2><ul class="list">${xs.map(row).join('')}</ul>` : '');
    const seg = `<div class="seg small rn-tabs" role="tablist"><button role="tab" aria-selected="${tab === 'soon'}" class="${tab === 'soon' ? 'on' : ''}" data-act="rnTab" data-v="soon">Coming up ${R.length}</button><button role="tab" aria-selected="${tab === 'done'}" class="${tab === 'done' ? 'on' : ''}" data-act="rnTab" data-v="done">Done ${D.length}</button></div>`;
    const body = tab === 'done'
      ? `<ul class="list al-first">${D.map((d) => `<li><div class="row"><span class="p"><b>${esc(d.name)}</b><small>${d.how === 'switched' ? `Switched${d.from ? ` from ${esc(d.from)}` : ''}${d.to ? ` to ${esc(d.to)}` : ''}` : 'Renewed'}${d.note ? ' · ' + esc(d.note) : ''}</small>${d.cost && d.was ? `<small class="rn-ch ${d.cost > d.was ? 'neg' : 'pos'}">${d.cost > d.was ? 'Up' : 'Down'} ${gbp(Math.abs(d.cost - d.was))}</small>` : ''}</span><span class="a"><b>${d.cost ? gbp(d.cost) : ''}</b><small>${fmtDate(d.date)}</small></span></div></li>`).join('') || '<li class="empty">When you mark one as renewed or switched, it\u2019s listed here.</li>'}</ul>`
      : (R.length ? `${grp('Passed', passed)}${grp('Next 60 days', soon)}${grp('Later', later)}` : `<section class="card al-first"><p class="small">Nothing yet. Add a renewal, or give a policy in Documents a renewal date.</p></section>`);
    return `<header><a href="#/more" class="back">‹ More</a><a class="link" href="#/help/docs">Help</a></header><h1 class="pad">Renewals</h1><p class="pad al-sub">Contracts and deals coming to an end</p>
      ${seg}${body}
      <div class="pad buttons"><button class="primary wide" data-act="rnAdd">Add a renewal</button></div>
      <p class="foot pad">From renewal dates on your Documents, maturity dates on savings and bonds, and any you add here. The cost is what you last paid a payee with a matching name, and the change is against the payment a year before. A note shows on Accounts 30 days before. No notifications.</p>`;
  };
  actions.rnTab = (el) => { sessionStorage.setItem('rnTab', el.dataset.v); api.render(); };

  const form = (r) => {
    const isNew = !r;
    r = r || { id: uid('rn'), every: 12, per: 'year' };
    const accs = L().accounts.filter((a) => !a.closed);
    const wrap = api.modal(isNew ? 'Add a renewal' : 'Change renewal', `<form class="form">
      <label><span>What it is</span><input name="name" value="${esc(r.name || '')}" placeholder="e.g. Car insurance" required></label>
      <label><span>Provider</span><input name="provider" value="${esc(r.provider || '')}" placeholder="e.g. Aviva"></label>
      <div class="two"><label><span>Renews or ends</span><input type="date" name="renew" value="${r.renew || addMonths(todayISO(), 1)}" required></label>
      <label><span>Then every</span><select name="every">${[[12, 'year'], [24, '2 years'], [36, '3 years'], [1, 'month'], [0, 'one-off (deal ends)']].map(([v, t]) => `<option value="${v}" ${+r.every === v ? 'selected' : ''}>${t}</option>`).join('')}</select></label></div>
      <div class="two"><label><span>Cost (optional)</span><input name="cost" inputmode="decimal" value="${r.cost ? (r.cost / 100).toFixed(2) : ''}" placeholder="From payments"></label>
      <label><span>Per</span><select name="per"><option value="year" ${r.per !== 'month' ? 'selected' : ''}>year</option><option value="month" ${r.per === 'month' ? 'selected' : ''}>month</option></select></label></div>
      <label><span>Payee words to find payments (optional)</span><input name="payee" value="${esc(r.payee || '')}" placeholder="Uses the provider if left blank"></label>
      <label><span>Account (optional)</span><select name="account"><option value="">None</option>${accs.map((a) => `<option value="${a.id}" ${a.id === r.account ? 'selected' : ''}>${esc(a.name)}</option>`).join('')}</select></label>
      <div class="buttons">${isNew ? '' : '<button type="button" class="danger" data-del>Delete</button>'}<button class="primary">Save</button></div></form>`);
    const f = wrap.querySelector('form');
    f.addEventListener('submit', (e) => {
      e.preventDefault();
      const cost = parseMoney(f.cost.value);
      const rec = { ...r, name: f.name.value.trim(), provider: f.provider.value.trim() || undefined, renew: f.renew.value, every: +f.every.value, cost: cost ? Math.abs(cost) : undefined, per: f.per.value, payee: f.payee.value.trim() || undefined, account: f.account.value || undefined };
      if (!rec.name || !rec.renew) return;
      const list = own().filter((x) => x.id !== rec.id); list.push(rec); saveOwn(list); api.closeModal(); api.toast(isNew ? 'Renewal added' : 'Saved');
    });
    wrap.querySelector('[data-del]')?.addEventListener('click', () => { if (confirm(`Delete ${r.name}?`)) { saveOwn(own().filter((x) => x.id !== r.id)); api.closeModal(); } });
  };
  actions.rnAdd = () => form(null);

  actions.rnOpen = (el) => {
    const key = el.dataset.k, today = todayISO();
    const r = renewalsList(L(), today).find((x) => x.key === key);
    if (!r) return;
    if (r.kind === 'account') { location.hash = `#/acct/${r.account}`; return; }
    const doc = r.kind === 'doc' ? (L().settings?.docs || []).find((d) => d.id === r.id) : null;
    const c = r.c;
    const wrap = api.modal(esc(r.name), `<div class="form">
      <p class="small">${r.provider ? esc(r.provider) + ' · ' : ''}${r.days < 0 ? 'Was due' : 'Renews'} ${fmtDate(r.renew)}${r.every === 0 ? ' (deal ends)' : ''}.</p>
      ${c ? `<p class="small">${c.from === 'you' ? 'Cost you entered' : `Last paid ${fmtDate(c.date)}`}: <b>${gbp(c.cost)} a ${c.per}</b>${c.prev ? `, against ${gbp(c.prev)} the time before` : ''}.</p>` : '<p class="small">No payment found to a payee with a matching name. Add the cost or payee words in Change.</p>'}
      <p class="small">When you've renewed or switched, say so and it moves on to the next date.</p>
      <div class="two rn-act"><button type="button" data-sw>Switched</button><button type="button" class="primary" data-re>Renewed</button></div>
      <div class="buttons">${doc ? '<button type="button" data-doc>Open the document</button>' : ''}${r.kind === 'own' ? '<button type="button" data-ed>Change</button>' : '<button type="button" data-ed>Change in Documents</button>'}</div></div>`);
    wrap.querySelector('[data-ed]').addEventListener('click', () => { api.closeModal(); if (r.kind === 'own') form(own().find((x) => x.id === r.id)); else location.hash = '#/docs'; });
    wrap.querySelector('[data-doc]')?.addEventListener('click', () => { api.closeModal(); location.hash = '#/docs'; setTimeout(() => document.querySelector(`[data-act="docOpen"][data-id="${doc.id}"]`)?.click(), 300); });
    const mark = (how) => {
      api.closeModal();
      const next = r.every ? addMonths(r.renew, r.every) : '';
      const w2 = api.modal(how === 'switched' ? 'Switched' : 'Renewed', `<form class="form">
        ${how === 'switched' ? `<label><span>New provider</span><input name="to" value=""></label>` : ''}
        <div class="two"><label><span>New cost</span><input name="cost" inputmode="decimal" value="" placeholder="${c ? (c.cost / 100).toFixed(2) : ''}"></label>
        <label><span>Per</span><select name="per"><option value="year" ${c?.per !== 'month' ? 'selected' : ''}>year</option><option value="month" ${c?.per === 'month' ? 'selected' : ''}>month</option></select></label></div>
        <label><span>Next renewal</span><input type="date" name="next" value="${next}"></label>
        <label><span>Note (optional)</span><input name="note" placeholder="e.g. haggled £40 off"></label>
        <div class="buttons"><button class="primary">Save</button></div></form>`);
      const f = w2.querySelector('form');
      f.addEventListener('submit', (e) => {
        e.preventDefault();
        const cost = Math.abs(parseMoney(f.cost.value) || 0) || undefined, nx = f.next.value, to = f.to?.value.trim();
        const done = [...(L().settings?.renewDone || []), { id: uid('rd'), name: r.name, date: today, how, from: how === 'switched' ? r.provider : undefined, to: to || undefined, cost, was: c?.per === f.per.value ? c?.cost : undefined, note: f.note.value.trim() || undefined }].slice(-200);
        const ops = [{ type: 'setSettings', settings: { renewDone: done } }];
        if (r.kind === 'own') {
          const list = own().map((x) => (x.id === r.id ? { ...x, renew: nx || x.renew, off: !nx || undefined, provider: to || x.provider, cost: cost ?? x.cost, prevCost: cost ? (x.cost ?? c?.cost) : x.prevCost, per: f.per.value } : x));
          ops.push({ type: 'setSettings', settings: { renewals: list } });
        } else if (doc) {
          const docs = (L().settings?.docs || []).map((d) => (d.id === doc.id ? { ...d, renew: nx || undefined, provider: to || d.provider } : d));
          ops.push({ type: 'setSettings', settings: { docs } });
        }
        api.store.apply(...ops); api.closeModal(); api.toast(nx ? `Next: ${fmtDate(nx)}` : 'Done');
      });
    };
    wrap.querySelector('[data-re]').addEventListener('click', () => mark('renewed'));
    wrap.querySelector('[data-sw]').addEventListener('click', () => mark('switched'));
  };

  api.notices.push(() => {
    const due = dueNow();
    if (!due.length) return '';
    const r = due[0];
    return `<a class="notice" href="#/renewals"><b>${due.length === 1 ? `${esc(r.name)} ${r.days < 0 ? 'was due' : 'renews'} ${r.days < 0 ? fmtDate(r.renew) : r.days === 0 ? 'today' : `in ${r.days} day${r.days === 1 ? '' : 's'}`}` : `${due.length} renewals due soon`}</b><span>Renewals</span></a>`;
  });
  api.renewalCount = () => { try { return dueNow().length; } catch { return 0; } };
}
