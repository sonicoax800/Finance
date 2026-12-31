// Self Assessment helper, ways to save tax, property, estate file, gifts and inheritance tax.
import { uid, fmt, fmtDate, todayISO, parseMoney, accountById, taxYearOf, taxYearLabel, taxYearsWithData, categoryName } from './ledger.js';
import { saBoxes, taxPrompts, rentalYear, propertyEquity, RENTAL_CATEGORIES, SA105, SA105_SHORT, SA_FORM_YEAR, giftsRegister, iht, GIFT_KINDS, NRB, RNRB, taperRate } from './taxplan.js';
import { multiLine } from './charts.js';
import { valueOf, holdings } from './invest.js';
import { toBase, currencyOf } from './ledger.js';
import { kindOf } from './pension.js';
import { BRAND, seal } from './brand.js';
import { coupleOn, partnerAssets, coupleSettings } from './couple.js';

export function installTaxPlan(api) {
  const { esc, $, actions, views } = api;
  const L = () => api.L;
  const whole = (p) => fmt(Math.round((p || 0) / 100) * 100).replace(/\.00$/, '');
  const est = () => L().settings?.estate || {};
  const setEst = (patch) => api.store.apply({ type: 'setSettings', settings: { estate: { ...est(), ...patch } } });
  const otherIncome = (y) => L().settings?.income?.[y] ?? null;
  const lastYear = () => taxYearOf(todayISO()) - 1;

  // ---------------- ways to save tax (Tax tab)
  api.taxPromptsCard = (y) => {
    const today = todayISO();
    if (y !== taxYearOf(today)) return '';
    const p = taxPrompts(L(), y, today, otherIncome(y));
    if (!p.items.length) return '';
    return `<section class="card report"><div class="report-head"><h2>Ways to save tax</h2><span class="small">${p.days} days to ${fmtDate(p.end)}</span></div>
      <ul class="tips">${p.items.slice(0, 3).map((i) => `<li><b>${esc(i.title)}</b><span>${esc(i.body)}</span></li>`).join('')}</ul>
      ${p.items.length > 3 ? `<details class="more-tips"><summary>${p.items.length - 3} more</summary><ul class="tips">${p.items.slice(3).map((i) => `<li><b>${esc(i.title)}</b><span>${esc(i.body)}</span></li>`).join('')}</ul></details>` : ''}
      ${otherIncome(y) == null ? '<p class="small">Enter your other income below for prompts about your savings allowance, dividends, Gift Aid and pension relief.</p>' : ''}
      <p class="foot">Prompts, not advice. Check your own circumstances before acting.</p></section>`;
  };

  // ---------------- Self Assessment helper
  views.sa = (yArg) => {
    const l = L(), today = todayISO();
    const years = taxYearsWithData(l, today);
    const y = +yArg || lastYear();
    const s = saBoxes(l, y, otherIncome(y));
    const val = (r) => (r.count ? String(r.value) : (r.value / 100).toFixed(2));
    const show = (r) => (r.count ? String(r.value) : fmt(r.value));
    return `<header><a href="#/reports/tax" class="back">‹ Reports</a><a class="link" href="#/help/sa">Help</a></header>
      <h1 class="pad">Self Assessment</h1>
      <div class="seg small pen-tabs sa-years">${[...new Set([...years, lastYear()])].sort().slice(-4).map((k) => `<a href="#/sa/${k}" class="${k === y ? 'on' : ''}">${taxYearLabel(k)}</a>`).join('')}</div>
      <p class="pad small">The figures from your records for each box of the ${taxYearLabel(y)} return. Tap a figure to copy it. ${y === taxYearOf(today) ? 'This tax year isn\'t over yet, so the figures will change.' : `The online return is due by 31 January ${y + 2}.`}</p>
      ${s.checked ? '' : `<p class="pad notice-inline">Box numbers were checked against the ${taxYearLabel(SA_FORM_YEAR)} forms. HMRC sometimes renumbers boxes, so match the wording too.</p>`}
      ${s.groups.map((g) => `<section class="card sa-group"><div class="report-head"><h2>${esc(g.title)}</h2><span class="small">${g.form} page ${g.page}</span></div>
        ${g.why ? `<p class="small ${g.needed ? '' : 'muted'}">${esc(g.why)}</p>` : ''}
        <ul class="sa-rows">${g.rows.map((r) => `<li><span class="sa-box">${esc(r.box)}</span><span class="sa-label">${esc(r.label)}${r.note ? `<small>${esc(r.note)}</small>` : ''}</span>
          <button class="sa-val" data-act="saCopy" data-v="${val(r)}" aria-label="Copy ${esc(r.label)}">${show(r)}</button></li>`).join('')}</ul></section>`).join('')}
      <section class="card"><div class="report-head"><h2>Not from your records</h2></div>
        <p class="small">These come from paperwork rather than your accounts: pay and tax from your P60 and P11D (Employment pages), State Pension and other pensions with tax taken off (TR 3 boxes 8 to 12), and any foreign income. Interest from a taxed source, like some bonds, goes in box 1 instead of box 2.</p></section>
      ${s.est ? `<section class="card"><div class="report-head"><h2>Rough tax on these</h2></div>
        <ul class="kv"><li><span>On savings, dividends and gains</span><b>${whole(s.est.investmentTax)}</b></li>
        ${s.rent.profit ? `<li><span>Rental profit</span><b>${whole(s.rent.profit)}</b></li><li><span>Credit for mortgage interest (20%)</span><b>−${whole(s.rent.financeCredit)}</b></li>` : ''}</ul>
        <p class="foot">Using other income of ${whole(otherIncome(y))} for ${taxYearLabel(y)} (set in Reports › Tax). HMRC's calculation is the one that counts.</p></section>` : ''}
      <a class="btn wide-btn pad-btn" href="#/taxsummary/${y}">Printable tax-year summary</a>
      <p class="foot pad">Check every figure against your statements and certificates before filing. Not tax advice.</p>`;
  };
  actions.saCopy = async (el) => {
    try { await navigator.clipboard.writeText(el.dataset.v); api.toast(`Copied ${el.dataset.v}`); } catch { api.toast(el.dataset.v); }
  };

  // ---------------- property
  views.property = () => {
    const l = L(), today = todayISO(), y = taxYearOf(today);
    const props = propertyEquity(l, today);
    const loans = l.accounts.filter((a) => a.type === 'loan' && !a.closed);
    const rent = rentalYear(l, y), rentLast = rentalYear(l, y - 1);
    const rentalCats = l.categories.filter((c) => c.sa105);
    const total = props.reduce((s, p) => s + p.equity, 0);
    const card = (p) => {
      const vals = p.vals;
      return `<section class="card"><div class="report-head"><h2>${esc(p.a.name)}</h2><a class="link" href="#/account/${p.a.id}">Values</a></div>
        <div class="stat-row"><div><span>Worth</span><b>${whole(p.value)}</b></div><div><span>Mortgage</span><b>${p.loan ? whole(p.owed) : '—'}</b></div><div><span>Equity</span><b class="pos">${whole(p.equity)}</b>${p.ltv != null && p.loan ? `<small>${Math.round(p.ltv * 100)}% loan to value</small>` : ''}</div></div>
        ${vals.length >= 2 ? api.chart((h) => multiLine(h, vals.map((v) => fmtDate(v.date).replace(/^\d+ /, '')), [{ name: 'Value', color: 'var(--series-in)', values: vals.map((v) => v.value) }], { tips: vals.map((v) => fmtDate(v.date)), height: 160 })) + `<p class="small">${whole(vals[vals.length - 1].value - vals[0].value)} ${vals[vals.length - 1].value >= vals[0].value ? 'up' : 'down'} since ${fmtDate(vals[0].date)}.</p>` : '<p class="small">Add values over time (Values) to see a history.</p>'}
        <div class="wf-grid"><label><span>Mortgage on it</span><select data-on="change" data-act="propSet" data-id="${p.a.id}" data-f="mortgage"><option value="">None</option>${loans.map((a) => `<option value="${a.id}" ${p.a.property?.mortgage === a.id ? 'selected' : ''}>${esc(a.name)}</option>`).join('')}</select></label>
          <label><span>Use</span><select data-on="change" data-act="propSet" data-id="${p.a.id}" data-f="let"><option value="">Our home</option><option value="1" ${p.let ? 'selected' : ''}>Let out</option></select></label></div></section>`;
    };
    return `<header><a href="#/more" class="back">‹ More</a><a class="link" href="#/help/property">Help</a></header>
      <h1 class="pad">Property</h1>
      ${props.length ? `<section class="hero slim-hero"><div class="hero-label">Equity in property</div><div class="hero-value">${whole(total)}</div><div class="hero-sub">${props.length} propert${props.length === 1 ? 'y' : 'ies'}, less mortgages</div></section>${props.map(card).join('')}`
        : '<p class="pad small">Add a property account (Accounts › New account › Property) and record its value to track equity here.</p>'}
      <section class="card"><div class="report-head"><h2>Rental income</h2><span class="small">${taxYearLabel(y)}</span></div>
        ${rentalCats.length ? `<ul class="kv"><li><span>Rent received</span><b>${whole(rent.income)}</b></li><li><span>Allowable costs</span><b>${whole(rent.expenses)}</b></li><li><span>Mortgage interest (20% credit)</span><b>${whole(rent.finance)}</b></li><li class="tot"><span>Taxable profit so far${rent.useAllowance ? '<small>using the £1,000 property allowance, which beats your costs</small>' : ''}</span><b>${whole(rent.profit)}</b></li></ul>
          ${rentLast.any ? `<p class="small">Last tax year: rent ${whole(rentLast.income)}, profit ${whole(rentLast.profit)}. <a href="#/sa/${y - 1}">Boxes for your return</a></p>` : ''}
          <h3 class="sub">Categories and their boxes</h3>
          <ul class="kv">${rentalCats.map((c) => `<li><span>${esc(categoryName(l, c.id))}</span><select data-on="change" data-act="catBox" data-id="${c.id}">${Object.entries(SA105_SHORT).map(([k, v]) => `<option value="${k}" ${+c.sa105 === +k ? 'selected' : ''}>Box ${k}: ${esc(v)}</option>`).join('')}<option value="">Not rental</option></select></li>`).join('')}</ul>
          <label class="add-cat"><span>Add another category</span><select data-on="change" data-act="catBoxAdd"><option value="">Choose…</option>${l.categories.filter((c) => !c.sa105).map((c) => `<option value="${c.id}">${esc(categoryName(l, c.id))}</option>`).join('')}</select></label>`
          : `<p class="small">Letting a property? Set up rental categories, each tied to its box on the UK property pages (SA105). Use them for rent and costs, and the app adds them up for your return.</p><button class="primary" data-act="rentalSetup">Set up rental categories</button>`}
      </section>`;
  };
  actions.propSet = (el) => {
    const a = accountById(L(), el.dataset.id); const v = el.value;
    const property = { ...(a.property || {}), [el.dataset.f]: el.dataset.f === 'let' ? !!v : v || null };
    api.store.apply({ type: 'upsertAccount', account: { ...a, property } });
  };
  actions.rentalSetup = () => {
    const l = L();
    for (const [name, box] of RENTAL_CATEGORIES) {
      const ex = l.categories.find((c) => c.name === name);
      api.store.apply({ type: 'upsertCategory', category: ex ? { ...ex, sa105: box } : { id: uid('c'), name, sa105: box, tax: null } });
    }
    api.toast('Rental categories added');
  };
  actions.catBox = (el) => { const c = L().categories.find((x) => x.id === el.dataset.id); api.store.apply({ type: 'upsertCategory', category: { ...c, sa105: el.value ? +el.value : null } }); };
  actions.catBoxAdd = (el) => { if (!el.value) return; const c = L().categories.find((x) => x.id === el.value); api.store.apply({ type: 'upsertCategory', category: { ...c, sa105: 29 } }); };

  // ---------------- estate file
  const FIELDS = [
    ['will', 'Where your will is kept', 'e.g. with Smith & Co solicitors; copy in the desk'],
    ['willDate', 'Date of your will', ''],
    ['executors', 'Executors', 'Names and how to reach them'],
    ['lpa', 'Lasting powers of attorney', 'Who, and where the documents are'],
    ['adviser', 'Solicitor, accountant or adviser', ''],
    ['funeral', 'Funeral wishes or plan', ''],
    ['digital', 'Where passwords and digital accounts are listed', 'e.g. password manager emergency access'],
    ['notes', 'Anything else', ''],
  ];
  views.estate = () => {
    const l = L(), e = est(), today = todayISO();
    const at = sessionStorage.getItem('estAt') || today;
    const nums = e.numbers || 'last4';
    const accts = l.accounts.filter((a) => !a.closed && (a.opened || '') <= at);
    const groups = [['Bank and savings', (a) => ['current', 'savings', 'cash'].includes(a.type)], ['Investments and ISAs', (a) => ['investment', 'isa'].includes(a.type)], ['Pensions', (a) => a.type === 'pension'], ['Property and other things', (a) => ['property', 'vehicle', 'asset'].includes(a.type)], ['Credit cards, loans and mortgages', (a) => ['loan', 'credit'].includes(a.type)]];
    const listed = new Set();
    const value = (a) => toBase(l, valueOf(l, a.id, at), currencyOf(l, a.id));
    const pol = e.policies || [];
    const docs = l.settings?.docs || [];
    const couple = coupleOn(l), pname = esc(l.settings?.couple?.name || 'your partner');
    const num = (x) => { const v = String(x || '').trim(); if (!v) return ''; if (nums === 'full') return esc(v); if (nums === 'none') return ''; return esc('••••' + v.replace(/\s/g, '').slice(-4)); };
    const ids = (a) => [a.accountNumber && num(a.accountNumber) && `Account ${num(a.accountNumber)}`, a.sortCode && nums !== 'none' && `sort code ${esc(a.sortCode)}`, a.reference && nums !== 'none' && `ref ${nums === 'full' ? esc(a.reference) : num(a.reference)}`].filter(Boolean).join(', ');
    const own = (a) => a.owner === 'joint' ? `Joint with ${pname}: usually passes straight to them` : a.owner === 'partner' ? `${pname}'s` : '';
    const kind = (a) => a.type === 'pension' ? (kindOf(a) === 'db' ? 'Final salary pension' : kindOf(a) === 'state' ? 'State Pension' : 'Pension pot') : '';
    const pen = (a) => a.type !== 'pension' ? '' : kindOf(a) === 'state' ? 'Stops on death; the Tell Us Once service tells the DWP.' : kindOf(a) === 'db' ? `Ask the scheme about a spouse's pension${a.pension?.spouse ? ` (${esc(a.pension.spouse)}% recorded)` : ''} and any lump sum.${a.pension?.nominee ? ` Nominated: ${esc(a.pension.nominee)}.` : ''}` : `Nominated: ${a.pension?.nominee ? esc(a.pension.nominee) : 'not recorded'}.`;
    const held = (a) => { if (!['investment', 'isa', 'pension'].includes(a.type)) return ''; const h = holdings(l, a.id, at).filter((x) => x.units > 0); return h.length ? h.slice(0, 12).map((x) => `${esc(x.sec?.ticker ? x.sec.ticker.replace(/\.(LON|L)$/i, '') : x.sec?.name || '')} ${x.units.toLocaleString('en-GB')}${x.value ? ` (${whole(x.value)})` : ''}`).join(', ') + (h.length > 12 ? `, and ${h.length - 12} more` : '') : ''; };
    const linked = (a) => docs.filter((d) => d.account === a.id).map((d) => esc(d.name)).join(', ');
    const row = (a) => {
      const v = value(a), showV = !(a.type === 'pension' && kindOf(a) !== 'dc');
      const bits = [ids(a), own(a), pen(a), held(a) && `Holds ${held(a)}`, linked(a) && `Documents: ${linked(a)}`].filter(Boolean);
      return `<tr><td><b>${esc(a.name)}</b>${kind(a) ? `<small>${kind(a)}</small>` : ''}${bits.map((x) => `<small>${x}</small>`).join('')}
        <small class="est-acc"><span class="no-print"><input class="estate-in acc-in" data-on="change" data-act="accSet" data-id="${a.id}" value="${esc(a.access || '')}" placeholder="How to reach them or get in" title="Phone, website, where the login is kept"></span><span class="print-only">${a.access ? 'Access: ' + esc(a.access) : ''}</span></small></td>
        <td>${esc(a.institution || a.pension?.provider || '')}</td><td class="num">${showV ? (v < 0 ? '−' : '') + whole(Math.abs(v)) : '<small>an income</small>'}</td></tr>`;
    };
    const sections = groups.map(([title, f]) => {
      const list = accts.filter((a) => f(a) && !listed.has(a.id)); list.forEach((a) => listed.add(a.id));
      if (!list.length) return { html: '', total: 0 };
      const total = list.filter((a) => !(a.type === 'pension' && kindOf(a) !== 'dc')).reduce((t, a) => t + value(a), 0);
      return { title, total, html: `<h2>${title}</h2><table class="tbl est-tbl"><thead><tr><th>Account and details</th><th>Provider</th><th class="num">Value</th></tr></thead><tbody>${list.map(row).join('')}<tr class="est-sum"><td colspan="2">Total</td><td class="num">${(total < 0 ? '−' : '') + whole(Math.abs(total))}</td></tr></tbody></table>` };
    });
    const rest = accts.filter((a) => !listed.has(a.id));
    const assets = sections.filter((x) => x.total > 0).reduce((t, x) => t + x.total, 0), debts = sections.filter((x) => x.total < 0).reduce((t, x) => t + x.total, 0);
    const pots = accts.filter((a) => a.type === 'pension' && kindOf(a) === 'dc').reduce((t, a) => t + value(a), 0);
    return `<div class="no-print"><header><a href="#/more" class="back">‹ More</a><a class="link" href="#/help/estate">Help</a></header></div>
      <article class="card print-doc estate-doc">
        <div class="doc-head">${seal('lg')}<div><h1>Estate file</h1><p class="small">${BRAND.name} · values on ${fmtDate(at)}${at !== today ? '' : ', today'} · made ${fmtDate(today)}</p></div></div>
        <p class="small no-print">For the people who would sort out your affairs: everything you hold, who it's with, how to reach them and roughly what it's worth on the date you choose. Fill in the notes, then print it, save it as a PDF, or save a copy to your Documents in OneDrive. Keep it with your will.</p>
        <div class="no-print est-opts">
          <label><span>Values on</span><input type="date" data-on="change" data-act="estAt" value="${at}" max="${today}"></label>
          <label><span>Account numbers</span><select data-on="change" data-act="estNums"><option value="last4" ${nums === 'last4' ? 'selected' : ''}>Last four digits</option><option value="full" ${nums === 'full' ? 'selected' : ''}>In full</option><option value="none" ${nums === 'none' ? 'selected' : ''}>Leave out</option></select></label>
        </div>
        ${nums === 'full' ? '<p class="small no-print est-warn">With account numbers in full, keep the printed or saved copy as safely as your will.</p>' : ''}
        <div class="buttons no-print"><button class="primary" data-act="printDoc">Print or save as PDF</button><button data-act="estSave">Save a copy to Documents</button></div>
        <section class="est-totals"><div><span>Assets</span><b>${whole(assets)}</b></div><div><span>Owed</span><b>${debts ? '−' + whole(-debts) : '£0'}</b></div><div><span>Net</span><b>${whole(assets + debts)}</b></div></section>
        <p class="small">Final salary and State Pensions are incomes, not lump sums, so they aren't in the totals.${pots ? ` Pension pots (${whole(pots)}) usually pass by the nomination, outside the will; from 6 April 2027 unused pots count towards inheritance tax.` : ''}${couple ? ` Joint accounts usually pass straight to ${pname}.` : ''}</p>
        <h2>Key documents and people</h2>
        <dl class="estate-dl">${FIELDS.map(([k, label, ph]) => `<dt>${label}</dt><dd><textarea class="estate-in" rows="1" data-on="change" data-act="estSet" data-f="${k}" placeholder="${esc(ph)}">${esc(e[k] || '')}</textarea><span class="print-only">${esc(e[k] || '—')}</span></dd>`).join('')}</dl>
        ${sections.map((x) => x.html).join('')}
        ${rest.length ? `<h2>Other accounts</h2><table class="tbl est-tbl"><tbody>${rest.map(row).join('')}</tbody></table>` : ''}
        <h2>Pension nominations</h2>
        <p class="small no-print">Who each pension should go to. Pensions usually pass outside your will, by the form you gave the provider.</p>
        <ul class="kv">${accts.filter((a) => a.type === 'pension' && kindOf(a) !== 'state').map((a) => `<li><span>${esc(a.name)}</span><span><input class="estate-in no-print nom" data-on="change" data-act="nomSet" data-id="${a.id}" value="${esc(a.pension?.nominee || '')}" placeholder="Not recorded"><span class="print-only">${esc(a.pension?.nominee || 'Not recorded')}</span></span></li>`).join('') || '<li>No pensions</li>'}</ul>
        <div class="report-head"><h2>Life insurance and other policies</h2><button class="link no-print" data-act="polEdit">＋ Add</button></div>
        ${pol.length ? `<table class="tbl"><thead><tr><th>Policy</th><th>Provider</th><th>Cover</th></tr></thead><tbody>${pol.map((p) => `<tr data-act="polEdit" data-id="${p.id}"><td>${esc(p.name)}${p.trust ? '<small>Written in trust</small>' : ''}${p.note ? `<small>${esc(p.note)}</small>` : ''}</td><td>${esc(p.provider || '')}</td><td>${p.cover ? whole(p.cover) : ''}</td></tr>`).join('')}</tbody></table>` : api.emptyState('Life cover and other policies your family should know about.', 'Add the first policy', 'data-act="polEdit"')}
        ${docs.length ? `<h2>Documents</h2><p class="small">Kept in OneDrive › Apps › Finance › Documents.</p><ul class="kv">${docs.map((d) => `<li><span>${esc(d.name)}</span><span>${esc(d.group || '')}${d.date ? ' · ' + fmtDate(d.date) : ''}</span></li>`).join('')}</ul>` : ''}
        <h2>First steps for an executor</h2>
        <ul class="est-steps"><li>Register the death, then use the government's Tell Us Once service, which tells HMRC, the DWP and other government offices in one go.</li><li>Contact each provider above with the death certificate; most banks share a bereavement service.</li><li>Ask each pension scheme what it pays out and to whom.</li><li>Values here are approximate. Providers give exact figures on the date of death.</li></ul>
        <p class="foot">Values are approximate on ${fmtDate(at)}: the latest balance, valuation or share price on or before that date. No passwords are included. Kept in your own OneDrive by ${BRAND.name}.</p>
      </article>`;
  };
  actions.estAt = (el) => { if (el.value) sessionStorage.setItem('estAt', el.value); else sessionStorage.removeItem('estAt'); api.render(); };
  actions.estNums = (el) => setEst({ numbers: el.value });
  actions.accSet = (el) => { const a = accountById(L(), el.dataset.id); if (a) api.store.apply({ type: 'upsertAccount', account: { ...a, access: el.value.trim() || undefined } }); };
  // a dated copy, as a web page that opens anywhere, saved into OneDrive › Apps › Finance › Documents › Property and legal
  actions.estSave = async () => {
    const doc = document.querySelector('.estate-doc'); if (!doc) return;
    const clone = doc.cloneNode(true);
    clone.querySelectorAll('.no-print').forEach((n) => n.remove());
    clone.querySelectorAll('.print-only').forEach((n) => n.classList.remove('print-only'));
    clone.querySelectorAll('svg').forEach((n) => n.remove());
    const at = sessionStorage.getItem('estAt') || todayISO();
    const css = 'body{font:14px/1.45 system-ui,sans-serif;color:#1d2a24;max-width:820px;margin:24px auto;padding:0 16px}h1{font-size:26px;margin:0}h2{font-size:17px;margin:22px 0 8px;border-bottom:1px solid #ddd;padding-bottom:4px}table{width:100%;border-collapse:collapse}td,th{padding:6px 4px;border-bottom:1px solid #eee;text-align:left;vertical-align:top}td.num,th.num{text-align:right}small{display:block;color:#5b6660}.est-totals{display:flex;gap:24px;margin:12px 0}.est-totals span{display:block;font-size:12px;color:#5b6660}.est-totals b{font-size:18px}.kv{list-style:none;padding:0}.kv li{display:flex;justify-content:space-between;gap:12px;border-bottom:1px solid #eee;padding:5px 0}dt{font-weight:600;margin-top:8px}dd{margin:2px 0 0}tr.est-sum td{font-weight:700}';
    const html = `<!DOCTYPE html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Estate file ${at}</title><style>${css}</style></head><body>${clone.innerHTML}</body></html>`;
    const name = `Estate file ${at}.html`, path = `Documents/Property and legal/${name}`;
    try {
      await api.store.storage.upload(path, new Blob([html], { type: 'text/html' }));
      const list = (L().settings?.docs || []).filter((d) => d.file?.path !== path);
      api.store.apply({ type: 'setSettings', settings: { docs: [...list, { id: uid('doc'), name: `Estate file, values on ${fmtDate(at)}`, group: 'Property and legal', date: todayISO(), file: { name, path, type: 'text/html', size: html.length } }] } });
      api.toast('Saved to Documents');
    } catch (err) { alert(`Couldn't save it to OneDrive: ${err.message || err}`); }
  };
  actions.estSet = (el) => setEst({ [el.dataset.f]: el.value.trim() });
  actions.nomSet = (el) => { const a = accountById(L(), el.dataset.id); api.store.apply({ type: 'upsertAccount', account: { ...a, pension: { ...(a.pension || {}), nominee: el.value.trim() } } }); };
  actions.polEdit = (el) => {
    const list = est().policies || [];
    const p = list.find((x) => x.id === el.dataset?.id) || { id: uid('p') };
    const isNew = !list.includes(p);
    const w = api.modal(isNew ? 'New policy' : 'Policy', `<form class="form">
      <label><span>Policy</span><input name="name" required value="${esc(p.name || '')}" placeholder="e.g. Life cover, critical illness"></label>
      <label><span>Provider</span><input name="provider" value="${esc(p.provider || '')}"></label>
      <label><span>Cover £</span><input name="cover" inputmode="decimal" value="${p.cover ? (p.cover / 100).toFixed(0) : ''}"></label>
      <label class="check"><input type="checkbox" name="trust" ${p.trust ? 'checked' : ''}> Written in trust (paid outside the estate)</label>
      <label><span>Note</span><input name="note" value="${esc(p.note || '')}" placeholder="e.g. ends 2035; paperwork in the filing cabinet"></label>
      <div class="buttons">${isNew ? '' : '<button type="button" class="danger" data-del>Delete</button>'}<button class="primary">Save</button></div></form>`);
    const form = $('form', w);
    $('[data-del]', form)?.addEventListener('click', () => { setEst({ policies: list.filter((x) => x.id !== p.id) }); api.closeModal(); });
    form.addEventListener('submit', (e) => {
      e.preventDefault();
      const np = { ...p, name: form.name.value.trim(), provider: form.provider.value.trim(), cover: Math.abs(parseMoney(form.cover.value) || 0), trust: form.trust.checked, note: form.note.value.trim() };
      setEst({ policies: isNew ? [...list, np] : list.map((x) => (x.id === p.id ? np : x)) });
      api.closeModal();
    });
  };

  // ---------------- gifts and inheritance tax
  views.gifts = () => {
    const l = L(), e = est(), today = todayISO();
    const rows = giftsRegister(e.gifts, today);
    // planning as a couple: married partners count as a couple here, with their accounts in this app added
    const pa = coupleOn(l) ? partnerAssets(l, today) : { total: 0, home: 0 };
    const c = coupleOn(l) && coupleSettings(l).married !== false ? { ...(e.couple || {}), on: true, widowed: false } : e.couple || {};
    const r = iht(l, today, { couple: !!c.on, partnerEstate: (c.partner || 0) + pa.total, partnerHome: (c.partnerHome || 0) + pa.home, transferNRB: c.widowed ? (c.nrbShare ?? 100) / 100 : 0, transferRNRB: c.widowed ? (c.rnrbShare ?? 100) / 100 : 0 });
    const s = r.single;
    const status = c.on ? 'couple' : c.widowed ? 'widowed' : 'single';
    return `<header><a href="#/more" class="back">‹ More</a><a class="link" href="#/help/estate">Help</a></header>
      <h1 class="pad">Inheritance tax and gifts</h1>
      <section class="card"><div class="report-head"><h2>If you died today</h2></div>
        <div class="seg small pen-tabs"><a href="#" data-act="ihtStatus" data-v="single" class="${status === 'single' ? 'on' : ''}">Single</a><a href="#" data-act="ihtStatus" data-v="couple" class="${status === 'couple' ? 'on' : ''}">Married or partner</a><a href="#" data-act="ihtStatus" data-v="widowed" class="${status === 'widowed' ? 'on' : ''}">Widowed</a></div>
        ${c.widowed ? `<div class="wf-grid"><label><span>Share of late partner's nil-rate band unused</span><span class="wf-in"><input inputmode="decimal" data-on="change" data-act="ihtSet" data-f="nrbShare" value="${c.nrbShare ?? 100}">%</span></label><label><span>…and of their home allowance</span><span class="wf-in"><input inputmode="decimal" data-on="change" data-act="ihtSet" data-f="rnrbShare" value="${c.rnrbShare ?? 100}">%</span></label></div>` : ''}
        ${c.on ? `<div class="wf-grid"><label><span>Your partner's estate (not in this app)</span><span class="wf-in">£<input inputmode="decimal" data-on="change" data-act="ihtSet" data-f="partner" data-money="1" value="${c.partner ? (c.partner / 100).toFixed(0) : ''}"></span></label><label><span>Their share of a home</span><span class="wf-in">£<input inputmode="decimal" data-on="change" data-act="ihtSet" data-f="partnerHome" data-money="1" value="${c.partnerHome ? (c.partnerHome / 100).toFixed(0) : ''}"></span></label></div>` : ''}
        <ul class="kv"><li><span>Everything you own, less what you owe</span><b>${whole(r.other)}</b></li><li><span>Pension pots ${today < r.potsFrom ? `(count from ${fmtDate(r.potsFrom)})` : ''}</span><b>${whole(r.potsLater)}</b></li>
          ${r.giftTotal ? `<li><span>Gifts in the last 7 years that still count</span><b>${whole(r.giftTotal)}</b></li>` : ''}
          <li><span>Your tax-free bands${s.rnrb ? ', including the home allowance' : ''}</span><b>${whole(s.nrb + s.rnrb)}</b></li></ul>
        <p>${c.on ? 'Left to your partner, nothing is due on the first death, and your unused bands pass to them. ' : ''}${c.on ? `On the second death, with both estates (${whole(r.couple.both)}) and both sets of bands (${whole(r.couple.nrb + r.couple.rnrb)}), inheritance tax could be about <b>${whole(r.couple.tax)}</b>.` : s.tax ? `Inheritance tax could be about <b>${whole(s.tax)}</b>.` : 'On these figures, no inheritance tax would be due.'}${s.giftTax ? ` Gifts over the nil-rate band could add about ${whole(s.giftTax)}, paid by the people who received them.` : ''}</p>
        ${!c.on && s.tax ? `<p class="small">Leaving it to a spouse or civil partner would be tax-free; leaving 10% or more of the taxable estate to charity cuts the rate from 40% to 36%.</p>` : ''}
        <p class="foot">Uses the ${whole(NRB)} nil-rate band and up to ${whole(RNRB)} home allowance when a home goes to children or grandchildren (tapered away above £2 million), both frozen until April 2031. Let property and final salary pensions are left out of the home figure and estate respectively. A rough guide, not advice.</p></section>
      <section class="card"><div class="report-head"><h2>Gifts</h2><button class="link" data-act="giftEdit">＋ Add</button></div>
        <p class="small">Gifts become free of inheritance tax 7 years after you make them. Each tax year £3,000 is exempt (plus last year's if unused), as are gifts to a spouse or charity, wedding gifts up to £5,000 to a child, and regular gifts from spare income.</p>
        ${rows.length ? `<ul class="list gifts">${[...rows].reverse().map((x) => `<li><a class="row" href="#" data-act="giftEdit" data-id="${x.g.id}"><span class="p"><b>${esc(x.g.to || 'Gift')}</b><small>${fmtDate(x.g.date)} · ${esc(GIFT_KINDS[x.g.kind] || 'Gift')}${x.why.length ? ` · ${esc(x.why.join(', '))}` : ''}</small>
          <small>${x.counts ? (x.live ? `${whole(x.counts)} counts until ${fmtDate(x.clearDate)}${x.age >= 3 ? ` · taper ${Math.round((1 - taperRate(x.age)) * 100)}% off any tax` : ''}` : `Clear since ${fmtDate(x.clearDate)}`) : 'Exempt'}</small></span>
          <span class="amt">${whole(x.g.amount)}${x.live ? `<span class="clock"><i style="width:${Math.min(100, (x.age / 7) * 100).toFixed(0)}%"></i></span>` : ''}</span></a></li>`).join('')}</ul>` : api.emptyState('Record gifts of money or things you give away, to keep track of the 7-year clock.', 'Add the first gift', 'data-act="giftEdit"')}
      </section>`;
  };
  actions.ihtStatus = (el) => setEst({ couple: { ...(est().couple || {}), on: el.dataset.v === 'couple', widowed: el.dataset.v === 'widowed' } });
  actions.ihtSet = (el) => { const v = el.dataset.money ? Math.abs(parseMoney(el.value) || 0) : Math.max(0, Math.min(100, parseFloat(el.value) || 0)); setEst({ couple: { ...(est().couple || {}), [el.dataset.f]: v } }); };
  actions.giftEdit = (el) => {
    const list = est().gifts || [];
    const g = list.find((x) => x.id === el.dataset?.id) || { id: uid('g'), date: todayISO(), kind: 'normal' };
    const isNew = !list.includes(g);
    const w = api.modal(isNew ? 'New gift' : 'Gift', `<form class="form">
      <label><span>To</span><input name="to" value="${esc(g.to || '')}" placeholder="e.g. Sarah (daughter)"></label>
      <label><span>Date</span><input type="date" name="date" required value="${esc(g.date)}"></label>
      <label><span>Amount or value £</span><input name="amount" inputmode="decimal" required value="${g.amount ? (g.amount / 100).toFixed(2) : ''}"></label>
      <label><span>Kind</span><select name="kind">${Object.entries(GIFT_KINDS).map(([k, v]) => `<option value="${k}" ${g.kind === k ? 'selected' : ''}>${v}</option>`).join('')}</select></label>
      <label><span>For a wedding: they are your</span><select name="rel"><option value="child" ${g.rel === 'child' ? 'selected' : ''}>Child (£5,000)</option><option value="grandchild" ${g.rel === 'grandchild' ? 'selected' : ''}>Grandchild (£2,500)</option><option value="other" ${!g.rel || g.rel === 'other' ? 'selected' : ''}>Anyone else (£1,000)</option></select></label>
      <label class="check"><input type="checkbox" name="small" ${g.small ? 'checked' : ''}> A small gift of £250 or less (to someone who had no other gift that year)</label>
      <label><span>Note</span><input name="note" value="${esc(g.note || '')}"></label>
      <div class="buttons">${isNew ? '' : '<button type="button" class="danger" data-del>Delete</button>'}<button class="primary">Save</button></div></form>`);
    const form = $('form', w);
    $('[data-del]', form)?.addEventListener('click', () => { setEst({ gifts: list.filter((x) => x.id !== g.id) }); api.closeModal(); });
    form.addEventListener('submit', (ev) => {
      ev.preventDefault();
      const ng = { ...g, to: form.to.value.trim(), date: form.date.value, amount: Math.abs(parseMoney(form.amount.value) || 0), kind: form.kind.value, rel: form.rel.value, small: form.small.checked, note: form.note.value.trim() };
      setEst({ gifts: isNew ? [...list, ng] : list.map((x) => (x.id === g.id ? ng : x)) });
      api.closeModal();
    });
  };
}
