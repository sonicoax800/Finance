// Investments › What your charges cost (#/charges), How spread out you are (#/spread),
// and Refunds to come (#/refunds), with "I've sent this back" on a transaction.
import { todayISO, fmt, fmtDate } from './ledger.js';
import { chargesReport, spreadChecks, refunds, refundAsks, refundLinkOps, BANK_GROUPS } from './fees.js';
import { targetSettings } from './target.js';

const addDays = (iso, n) => new Date(Date.parse(iso) + n * 86400000).toISOString().slice(0, 10);

export function installFees(api) {
  const { esc, actions, views } = api;
  const L = () => api.L;
  const gbp = (p) => '£' + Math.round((p || 0) / 100).toLocaleString('en-GB');
  const dob = () => { const d = L().settings?.dob; return d && !/^\d{4}$/.test(String(d)) ? d : null; };
  // remembered until anything changes, as the Accounts screen asks on every visit
  const memo = (fn) => { let k = null, v = null; return () => { const key = `${api.store.lastChange}|${L().transactions.length}|${todayISO()}`; if (key !== k) { k = key; v = fn(); } return v; }; };
  const spreadNow = memo(() => spreadChecks(L(), todayISO())), refundsNow = memo(() => refunds(L(), todayISO())), asksNow = memo(() => refundAsks(L(), todayISO()));
  const head = (title, sub, back = '#/shares', label = 'Investments', help = 'investments') => `<header><a href="${back}" class="back">‹ ${label}</a><a class="link" href="#/help/${help}">Help</a></header><h1 class="pad">${title}</h1><p class="pad al-sub">${sub}</p>`;

  // ---------- charges
  views.charges = () => {
    const H = head('What your charges cost', 'Fund and platform charges, in pounds');
    if (!dob()) return `${H}<section class="card al-first"><p class="small">Add your date of birth on Retirement › Pensions first: charges over your plan need its dates.</p></section>`;
    const C = chargesReport(L(), todayISO(), dob());
    if (C.needDob) return H;
    const plan = sessionStorage.getItem('chMode') === 'plan';
    const seg = `<div class="seg small od-seg al-first" role="radiogroup" aria-label="Show"><button role="radio" aria-checked="${!plan}" class="${plan ? '' : 'on'}" data-act="chMode" data-v="year">This year</button><button role="radio" aria-checked="${plan}" class="${plan ? 'on' : ''}" data-act="chMode" data-v="plan">Over your plan</button></div>`;
    const top = `<section class="card ch-top"><small>${plan ? `Your charges over your plan, to ${C.untilAge}` : 'Your charges this year'}</small><b>${gbp(plan ? C.plan : C.year)}</b>
      <p class="small">${plan ? `In today's money.${C.plan > C.planLow + 100000 ? ` At ${C.low.toFixed(2)}% on everything, it would be ${gbp(C.planLow)}: about ${gbp(C.plan - C.planLow)} more left for you or your family.` : ''}` : `${C.pct.toFixed(2)}% of the ${gbp(C.invested)} you have invested. About ${gbp(C.year / 12)} a month.`}</p></section>`;
    const row = (r) => `<li class="ch-row"><div class="ch-l"><b>${esc(r.name)}</b><small>${r.fund ? `Funds ${r.fund.pct.toFixed(2)}% from factsheets${r.fund.known < 0.99 ? ` (${Math.round(r.fund.known * 100)}% of it known)` : ''}. ` : ''}Total charge
        <input class="ch-pct" inputmode="decimal" data-on="change" data-act="chSet" data-id="${r.id}" data-pot="${r.kind === 'pot' ? 1 : ''}" value="${r.pct || ''}" placeholder="0" aria-label="${esc(r.name)}: total charge, % a year">% a year</small></div>
      <div class="ch-r"><b>${gbp(plan ? r.plan : r.year)}</b><small class="${r.pct > 0.75 ? 'neg' : ''}">${r.pct ? `${r.pct.toFixed(2)}%` : 'Not set'}</small></div></li>`;
    const list = `<h2 class="pad ip-h">Account by account</h2><section class="card"><ul class="ch-list">${C.rows.map(row).join('')}
      ${C.finals.map((n) => `<li class="ch-row"><div class="ch-l"><b>${esc(n)}</b><small>Final salary: no charges to you</small></div><div class="ch-r"><b>£0</b><small>—</small></div></li>`).join('')}</ul>
      <p class="foot">The total charge is the fund's ongoing charge (OCF, on its factsheet) plus the platform or product charge. It's what the plan takes off each year. Enter a fund's OCF on the fund (Investments › Prices) and it's shown here as a guide.</p></section>`;
    let tip = '';
    if (C.worst) {
      const O0 = api.oddsWith ? api.oddsWith({}) : null, O1 = api.oddsWith ? api.oddsWith({ override: { chargeOver: { [C.worst.id]: 0.25 } } }) : null;
      const save = Math.round(C.worst.now * (C.worst.pct - 0.25) / 100);
      tip = `<section class="card ch-tip"><b>Where a cheaper fund would help most</b>
        <p class="small">${esc(C.worst.name)} is ${C.worst.pct.toFixed(2)}% in all. At 0.25% (a typical index tracker on a low-cost platform) you'd pay <b>${gbp(save)} a year less</b>${O0 && O1 && !O0.error && !O1.error && !O0.needDob ? `, and Will it last? goes from <b>${O0.pct}% to ${O1.pct}%</b>` : O0?.needDob ? '' : ', and Will it last? is working out the difference'}.</p>
        <p class="small">Check exit fees and any guarantees first: some older pensions have a guaranteed annuity rate or protected tax-free cash you'd lose by moving.</p></section>`;
    }
    return `${H}${seg}${top}${list}${tip}<p class="foot pad">Over your plan: in today's money, from now to the end of your plan, as the plan grows and spends each pot. A guide, not advice.</p>`;
  };
  actions.chMode = (el) => { sessionStorage.setItem('chMode', el.dataset.v); api.render(); };
  actions.chSet = (el) => {
    const v = el.value.trim() === '' ? null : Math.max(0, Math.min(5, +el.value.replace(',', '.')));
    if (v != null && !isFinite(v)) return;
    const id = el.dataset.id, a = L().accounts.find((x) => x.id === id);
    if (el.dataset.pot && a) api.store.apply({ type: 'upsertAccount', account: { ...a, pension: { ...(a.pension || {}), charge: v } } });
    else { const c = targetSettings(L()), so = { ...(c.sources || {}) }; so[id] = { ...(so[id] || {}), charge: v }; api.store.apply({ type: 'setSettings', settings: { penTarget: { ...c, sources: so } } }); }
  };

  // ---------- spread
  const LV = { high: ['High', 'neg'], medium: ['Medium', 'warn'], low: ['Low', 'pos'] };
  views.spread = () => {
    const S = spreadNow();
    return `${head('How spread out you are', 'Where too much rests on one thing')}
      ${S.length ? S.map((x, i) => `<a class="card sp-card ${i ? '' : 'al-first'}" href="${x.href}"><div class="sp-h"><b>${esc(x.title)}</b><i class="sp-lv ${LV[x.level][1]}">${LV[x.level][0]}</i></div><p class="small">${esc(x.body)}</p><small class="sp-where">${esc(x.where)}</small></a>`).join('')
        : '<section class="card al-first"><p class="small">Nothing stands out. Add what your funds hold under Inside your funds to check companies and regions too.</p></section>'}
      <p class="foot pad">High: cash over £120,000 with one banking group, or one company over 10% of what you've invested. Medium: cash near the limit, one share over 20% of the shares you hold directly, or one part of the world over half your investments. A high one shows as a note on Accounts. Banks that share a licence count together: ${BANK_GROUPS.map(([g]) => g).join(', ')}; others go by each account's provider, so check yours at fscs.org.uk. Pensions and investments have their own protection; this check covers cash.</p>`;
  };
  api.notices.push(() => {
    const S = spreadNow().filter((x) => x.level === 'high');
    return S.length ? `<a class="notice" href="#/spread"><b>${esc(S[0].title)}${S.length > 1 ? ` and ${S.length - 1} more` : ''}</b><span>Check</span></a>` : '';
  });

  // ---------- refunds
  api.refundCount = () => refundsNow().waiting.length;
  views.refunds = () => {
    const R = refundsNow();
    const row = (x, done) => `<li><a href="#" class="row" data-act="rfOpen" data-id="${x.t.id}"><span class="p"><b>${esc(x.t.payee || 'Payment')}</b><small>${done ? (x.match ? `Matched to ${fmtDate(x.match.date)}, ${esc(x.account)}` : 'Marked as arrived') : `${x.t.refund.note ? esc(x.t.refund.note) + ' · ' : ''}${fmtDate(x.t.refund.at || x.t.date)} · ${esc(x.account)} · expected by ${fmtDate(x.by)}`}</small></span>
      <span class="rf-r"><b class="${done ? 'pos' : ''}">${done ? '✓ ' : ''}${fmt(x.want)}</b><small class="${x.late ? 'neg' : ''}">${done ? '' : x.late ? `${x.late} day${x.late === 1 ? '' : 's'} late` : `${x.days} day${x.days === 1 ? '' : 's'}`}</small></span></a></li>`;
    const A = asksNow();
    const ask = (a) => `<li class="rf-ask"><div><b>${fmt(a.x.amount)} from ${esc(a.x.payee || 'a payee')}</b><small>${fmtDate(a.x.date)} · ${esc(a.account)}</small>
      <p class="small">Is this a refund of the ${fmt(-a.pay.amount)} you paid ${esc(a.pay.payee || '')} on ${fmtDate(a.pay.date)}?</p>
      <div class="rf-ask-b"><button class="primary" data-act="rfYes" data-x="${a.x.id}" data-p="${a.pay.id}">Yes</button><button data-act="rfNo" data-x="${a.x.id}">No</button><button class="link" data-act="rfPick" data-x="${a.x.id}">It\u2019s a refund for something else\u2026</button></div></div></li>`;
    return `${head('Refunds to come', 'Things you\u2019ve sent back, until the money arrives', '#/more', 'More', 'transactions')}
      ${A.length ? `<h2 class="pad ip-h al-first">Is this a refund?</h2><ul class="list rf-asks">${A.map(ask).join('')}</ul>` : ''}
      <h2 class="pad ip-h${A.length ? '' : ' al-first'}">Waiting</h2><ul class="list">${R.waiting.map((x) => row(x, false)).join('') || '<li class="empty">Nothing waiting.</li>'}</ul>
      ${R.arrived.length ? `<h2 class="pad ip-h">Arrived</h2><ul class="list">${R.arrived.map((x) => row(x, true)).join('')}</ul>` : ''}
      <p class="foot pad">On a transaction, tap <b>I\u2019ve sent this back</b>. When money comes into the same account from a payee with the same name, within 10% of the amount, it's matched and ticked off here. Money in from someone you paid in the last 90 days, within 10% of what you paid, is asked about above, even if you didn't mark it; pay, transfers and regular money in are left out. A late one shows as a note on Accounts. No notifications.</p>`;
  };
  api.notices.push(() => { const A = asksNow(); return A.length ? `<a class="notice" href="#/refunds"><b>Is ${fmt(A[0].x.amount)} from ${esc(A[0].x.payee || 'a payee')} a refund?${A.length > 1 ? ` And ${A.length - 1} more` : ''}</b><span>Answer</span></a>` : ''; });
  const linkRefund = (x, pay) => { api.store.apply(...refundLinkOps(L(), x, pay, todayISO())); api.toast('Linked as a refund'); };
  const txn = (id) => L().transactions.find((t) => t.id === id);
  actions.rfYes = (el) => { const x = txn(el.dataset.x), p = txn(el.dataset.p); if (x && p) linkRefund(x, p); };
  actions.rfNo = (el) => { api.store.apply({ type: 'dismiss', key: 'rfask:' + el.dataset.x }); api.toast('Won\u2019t ask about that one again'); };
  actions.rfPick = (el) => {
    const x = txn(el.dataset.x); if (!x) return;
    const from = addDays(x.date, -180);
    const pays = L().transactions.filter((t) => t.account === x.account && t.amount < 0 && !t.to && !t.inv && t.date >= from && t.date <= x.date && !(t.refund && t.refund.got))
      .sort((a, b) => Math.abs(-a.amount - x.amount) - Math.abs(-b.amount - x.amount)).slice(0, 40);
    const wrap = api.modal('Which payment is it a refund of?', `<p class="small pad">${fmt(x.amount)} from ${esc(x.payee || 'a payee')}, ${fmtDate(x.date)}. Payments from the same account in the 6 months before, closest amount first.</p>
      <ul class="list">${pays.map((t) => `<li><button class="row rf-pick" data-id="${t.id}"><span class="p"><b>${esc(t.payee || 'Payment')}</b><small>${fmtDate(t.date)}</small></span><span class="a"><b>${fmt(-t.amount)}</b></span></button></li>`).join('') || '<li class="empty">No payments from this account in that time.</li>'}</ul>`);
    wrap.querySelectorAll('.rf-pick').forEach((b) => b.addEventListener('click', () => { const p = txn(b.dataset.id); api.closeModal(); if (p) linkRefund(txn(x.id), p); }));
  };
  api.notices.push(() => { const n = refundsNow().late.length; return n ? `<a class="notice" href="#/refunds"><b>${n} refund${n === 1 ? '' : 's'} late</b><span>Refunds</span></a>` : ''; });
  const save = (t, refund) => { const u = { ...t }; if (refund) u.refund = refund; else delete u.refund; api.store.apply({ type: 'upsertTxn', txn: u }); };
  const form = (t) => {
    const r = t.refund || {}, today = todayISO();
    const wrap = api.modal(t.refund ? 'Refund to come' : 'I\u2019ve sent this back', `<form class="form">
      <p class="small">${esc(t.payee || 'Payment')}, ${fmtDate(t.date)}, ${fmt(t.amount)}</p>
      <div class="two"><label><span>Refund expected</span><input name="amount" inputmode="decimal" value="${((r.amount || Math.abs(t.amount)) / 100).toFixed(2)}"></label>
      <label><span>By</span><input type="date" name="by" value="${r.by || addDays(today, 30)}"></label></div>
      <label><span>What it was (optional)</span><input name="note" value="${esc(r.note || '')}" placeholder="e.g. coat"></label>
      <div class="buttons">${t.refund ? '<button type="button" data-got>It\u2019s arrived</button><button type="button" class="danger" data-rm>Not coming</button>' : ''}<button class="primary">Save</button></div></form>`);
    const f = wrap.querySelector('form');
    f.addEventListener('submit', (e) => { e.preventDefault(); const amt = Math.round(Math.abs(parseFloat(f.amount.value.replace(/[£,]/g, '')) || 0) * 100); if (!amt) return; save(t, { ...r, amount: amt, by: f.by.value || addDays(today, 30), at: r.at || today, note: f.note.value.trim() || undefined }); api.closeModal(); api.toast(t.refund ? 'Saved' : 'Added to Refunds to come'); });
    wrap.querySelector('[data-got]')?.addEventListener('click', () => { save(t, { ...r, got: true, gotAt: today }); api.closeModal(); });
    wrap.querySelector('[data-rm]')?.addEventListener('click', () => { save(t, null); api.closeModal(); });
  };
  actions.rfOpen = (el, e) => { e?.preventDefault?.(); const t = L().transactions.find((x) => x.id === el.dataset.id); if (t) form(t); };
  api.txnHooks.push((wrap, t, existing) => {
    if (!existing || !(existing.amount < 0) || existing.to || existing.inv) return;
    const btns = wrap.querySelector('form .buttons'); if (!btns) return;
    btns.insertAdjacentHTML('beforebegin', `<button type="button" class="wide rf-btn">${existing.refund ? `↩ Refund to come: ${fmt(existing.refund.amount)}` : '↩ I\u2019ve sent this back'}</button>`);
    wrap.querySelector('.rf-btn').addEventListener('click', () => { api.closeModal(); form(L().transactions.find((x) => x.id === existing.id) || existing); });
  });
}
