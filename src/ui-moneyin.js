// Money coming in on One-off costs (#/oneoffs), selling a property (#/sale/<id>), delaying the State Pension
// (#/odds/defer) and how your target compares with the Retirement Living Standards (#/target/standards).
import { uid, todayISO, fmtDate, toBase, currencyOf, taxYearOf } from './ledger.js';
import { valueOf } from './invest.js';
import { targetSettings, targetPlan, targetSources, moneyInIncomes, tyLabel } from './target.js';
import { saleMath, CGT, DEFER_RATE, tyOf } from './sale.js';
import { RLS, RLS_NAMES, rlsPlace } from './rls.js';
import { lifePeople, chanceReach } from './life.js';
import { coupleOn, coupleSettings, partnerName } from './couple.js';
import { rentalYear } from './taxplan.js';

export function installMoneyIn(api) {
  const { esc, actions, views } = api;
  const L = () => api.L;
  const gbp = (p) => '£' + Math.round((p || 0) / 100).toLocaleString('en-GB');
  const cfg = () => targetSettings(L());
  const dob = () => { const d = L().settings?.dob; return d && !/^\d{4}$/.test(String(d)) ? d : null; };
  const save = (penTarget) => api.store.apply({ type: 'setSettings', settings: { penTarget: { ...cfg(), ...penTarget } } });
  const list = () => cfg().moneyIn || [];
  const pct = (o) => (!o ? '…' : o.error || o.needDob ? '—' : `${o.pct}%`);
  const nm = () => esc(partnerName(L()) || 'your partner');
  const props = () => L().accounts.filter((a) => a.type === 'property' && !a.closed);
  const dests = () => targetSources(L(), cfg()).filter((s) => s.kind !== 'pot');
  const incomes = () => (dob() ? moneyInIncomes(L(), todayISO(), dob(), {}) : { me: { any: 0 }, them: { any: 0 } });
  const withThem = (m) => {
    const I = incomes(), out = { ...I, me: { ...I.me } };
    if (m.meIncome != null && m.date) out.me[tyOf(m.date)] = m.meIncome;
    if (m.themIncome != null) out.them = { any: m.themIncome };
    return out;
  };

  // ---------- money in, on the One-off costs screen
  const oneoffs = views.oneoffs;
  views.oneoffs = (...a) => {
    const html = oneoffs(...a).replace('<h1 class="pad">One-off costs</h1>', '<h1 class="pad">One-off costs and money in</h1>');
    if (!dob()) return html;
    const today = todayISO(), xs = list();
    const rows = xs.map((m) => {
      const S = m.kind === 'sale' ? saleMath(L(), m, today, withThem(m)) : null;
      const amt = S ? S.keep : m.amount;
      return `<li><a class="row mrow cs-row" href="${S ? `#/sale/${m.id}` : '#'}" ${S ? '' : `data-act="miEdit" data-id="${m.id}"`}><span class="ml"><b>${esc(m.name)}</b><small class="msub">${fmtDate(m.date)}${S ? `, after ${gbp(S.cgt)} tax${S.owed ? ' and the mortgage' : ''}` : ''}</small></span><span class="mx"><b class="pos">+${gbp(amt)}</b></span></a></li>`;
    }).join('');
    const O = xs.length ? api.oddsWith({}) : null, O0 = xs.length ? api.oddsWith({ override: { moneyIn: [] } }) : null;
    const sec = `<h2 class="pad ip-h">Money coming in</h2>
      ${xs.length ? `<section class="card"><div class="stat-row"><div><span>Coming in</span><b>${gbp(xs.reduce((t, m) => t + (m.kind === 'sale' ? saleMath(L(), m, today, withThem(m)).keep : m.amount), 0))}</b></div><div><span>Odds now</span><b>${pct(O)}</b></div><div><span>Without it</span><b>${pct(O0)}</b></div></div></section>
      <section class="card"><ul class="list">${rows}</ul></section>` : '<section class="card"><p class="small">An inheritance, a lump sum, or selling a property: money that comes in on a date and goes into one of your accounts in the plan.</p></section>'}
      <div class="buttons pad">${props().length ? '<button data-act="miEdit" data-kind="sale">Sell a property</button>' : ''}<button class="primary" data-act="miEdit">Add money coming in</button></div>`;
    return html + sec;
  };

  // the form, for money in or a sale
  actions.miEdit = (el, e) => {
    e?.preventDefault?.();
    const m0 = list().find((x) => x.id === el.dataset.id) || { id: uid('mi'), kind: el.dataset.kind || 'other', date: '' };
    const isNew = !list().some((x) => x.id === m0.id), sale = m0.kind === 'sale';
    const ps = props(), p0 = ps.find((a) => a.id === m0.property) || ps[0];
    const money = (n, label, v, ph = '') => `<label><span>${label}</span><span class="wf-in">£<input name="${n}" inputmode="decimal" value="${v != null && v !== '' ? Math.round(v / 100) : ''}" placeholder="${ph}"></span></label>`;
    const owner = (a) => a?.owner === 'joint' ? 'jointly' : a?.owner === 'partner' ? `by ${nm()}` : 'by you';
    const today = todayISO();
    const val = p0 ? toBase(L(), valueOf(L(), p0.id, today), currencyOf(L(), p0.id)) : 0;
    const w = api.modal(sale ? (isNew ? 'Sell a property' : m0.name) : isNew ? 'Money coming in' : m0.name, `<form class="form">
      ${sale ? `<label><span>Property</span><select name="property">${ps.map((a) => `<option value="${a.id}" ${a.id === p0?.id ? 'selected' : ''}>${esc(a.name)}</option>`).join('')}</select></label>
        <p class="small mi-own">Owned ${owner(p0)}${p0?.property?.let ? ', and let' : ', not let'}. Set this on the property's account.</p>` : `<label><span>What it is</span><input name="name" required value="${esc(m0.name || '')}" placeholder="e.g. Inheritance"></label>`}
      <div class="two">${sale ? money('price', 'Sale price', m0.price ?? val, 'its value') : money('amount', "Amount, today's money", m0.amount)}
        <label><span>${sale ? 'Completes' : 'When'}</span><input type="date" name="date" required value="${esc(m0.date || '')}"></label></div>
      ${sale ? `<div class="two">${money('costs', 'Selling costs', m0.costs, 'agent, solicitor')}${money('bought', 'What you paid', m0.bought)}</div>
        <div class="two">${money('improve', 'Improvements', m0.improve, 'e.g. extension')}${money('relief', 'Tax-free part of the gain', m0.relief, 'main home relief')}</div>
        <div class="mi-run">${money('run', 'Running costs you\u2019d stop paying, a year', m0.run, 'council tax, insurance, upkeep')}</div>
        ${money('meIncome', 'Your taxable income that year', m0.meIncome ?? (m0.date ? incomes().me[tyOf(m0.date)] : null), 'before tax, from your plan')}
        ${coupleOn(L()) ? `<div class="mi-them">${money('themIncome', `${nm()}'s taxable income that year`, m0.themIncome ?? coupleSettings(L()).income, 'before tax')}</div>` : ''}` : ''}
      <label><span>Goes into</span><select name="into">${dests().map((s) => `<option value="${s.id}" ${s.id === m0.into ? 'selected' : ''}>${esc(s.a.name)}</option>`).join('')}</select></label>
      ${sale ? '<p class="small">What you paid includes buying costs such as stamp duty and the solicitor. The tax-free part is for main home relief, if either of you ever lived there as your main home: an accountant can tell you how much.</p>' : ''}
      <div class="buttons">${isNew ? '' : '<button type="button" class="danger" data-del>Delete</button>'}<button class="primary">Save</button></div></form>`);
    const f = w.querySelector('form');
    const num = (n) => { const x = f[n]?.value?.replace(/[£,\s]/g, ''); return x ? Math.round(parseFloat(x) * 100) : null; };
    let priceTouched = !!m0.price;
    if (sale) f.price.addEventListener('input', () => { priceTouched = true; });
    if (sale) f.date.addEventListener('change', () => { if (f.meIncome && !f.meIncome.dataset.touched && f.date.value) { const v = incomes().me[tyOf(f.date.value)]; f.meIncome.value = v != null ? Math.round(v / 100) : ''; } });
    if (sale) f.meIncome.addEventListener('input', () => { f.meIncome.dataset.touched = '1'; });
    const sync = () => { if (!sale) return; const a = ps.find((x) => x.id === f.property.value);
      if (!priceTouched && a) f.price.value = Math.round(toBase(L(), valueOf(L(), a.id, todayISO()), currencyOf(L(), a.id)) / 100); w.querySelector('.mi-own').textContent = `Owned ${owner(a)}${a?.property?.let ? ', and let' : ', not let'}. Set this on the property\u2019s account.`; w.querySelector('.mi-run').hidden = !!a?.property?.let; const t = w.querySelector('.mi-them'); if (t) t.hidden = a?.owner !== 'joint' && a?.owner !== 'partner'; };
    if (sale) { f.property.addEventListener('change', sync); sync(); }
    w.querySelector('[data-del]')?.addEventListener('click', () => { save({ moneyIn: list().filter((x) => x.id !== m0.id) }); api.closeModal(); if (location.hash.startsWith('#/sale')) location.hash = '#/oneoffs'; });
    f.addEventListener('submit', (ev) => {
      ev.preventDefault();
      const a = sale ? ps.find((x) => x.id === f.property.value) : null;
      const m = { ...m0, date: f.date.value, into: f.into.value };
      if (sale) Object.assign(m, { property: a.id, name: `Selling ${a.name}`, price: num('price'), costs: num('costs') || 0, bought: num('bought') || 0, improve: num('improve') || 0, relief: num('relief') || 0, run: a.property?.let ? 0 : num('run') || 0, themIncome: f.themIncome ? num('themIncome') : undefined, meIncome: num('meIncome') ?? undefined });
      else Object.assign(m, { name: f.name.value.trim() || 'Money in', amount: num('amount') || 0 });
      if (sale && !m.bought) { if (!confirm('No purchase price: the whole sale counts as a gain. Save anyway?')) return; }
      save({ moneyIn: [...list().filter((x) => x.id !== m.id), m] });
      api.closeModal();
      if (sale) location.hash = `#/sale/${m.id}`;
    });
  };

  // ---------- selling a property
  views.sale = (id) => {
    const m = list().find((x) => x.id === id);
    const head = (t) => `<header><a href="#/oneoffs" class="back">‹ One-off costs and money in</a><a class="link" href="#/help/money-in">Help</a></header><h1 class="pad">${t}</h1><p class="pad al-sub">What you\u2019d keep, after tax and the mortgage</p>`;
    if (!m || !dob()) return `${head('Selling a property')}<section class="card al-first"><p class="small">Not found.</p></section>`;
    const today = todayISO(), S = saleMath(L(), m, today, withThem(m));
    const who = (p) => (p.who === 'me' ? 'you' : nm());
    const how = (p) => (p.tax ? `${gbp(p.taxable)} after ${gbp(CGT.aea)} free: ${p.at18 ? `${gbp(p.at18)} at 18%` : ''}${p.at18 && p.at24 ? ', ' : ''}${p.at24 ? `${gbp(p.at24)} at 24%` : ''}` : `${gbp(p.gain)} gain, within the ${gbp(CGT.aea)} tax-free`);
    const dest = dests().find((s) => s.id === m.into) || dests().find((s) => s.cashLike) || dests()[0];
    const O = api.oddsWith({}), O0 = api.oddsWith({ override: { moneyIn: list().filter((x) => x.id !== m.id) } });
    const rent = S.rent ? (() => { const y = taxYearOf(today) - 1; try { const r = rentalYear(L(), y), p = r.byProp?.get?.(m.property) || r.byProp?.[m.property]; const v = p ? p.income - p.costs : r.profit; return v > 0 ? v : null; } catch { return null; } })() : null;
    const alt = S.alt && S.alt.save > 0 ? `<section class="card ch-tip"><b>Completing on or after 6 April saves ${gbp(S.alt.save)}</b><p class="small">The gain would fall in ${tyLabel(S.alt.y)}, when your income in the plan is lower, so more of it is taxed at 18%.</p></section>`
      : S.alt && S.alt.save < 0 ? `<section class="card"><p class="small">Completing before 6 April is ${gbp(-S.alt.save)} cheaper than after it.</p></section>`
      : S.alt ? '<section class="card"><p class="small">Completing either side of 6 April makes no difference to the tax here. If your income will be lower next tax year, change "Your taxable income that year" to see.</p></section>' : '';
    return `${head(esc(m.name))}
      <section class="card al-first"><ul class="ch-list">
        <li class="ch-row"><span>Sale price</span><b>${gbp(S.price)}</b></li>
        ${S.costs ? `<li class="ch-row"><span>Selling costs</span><b>−${gbp(S.costs)}</b></li>` : ''}
        ${S.owed ? `<li class="ch-row"><span>Mortgage to pay off</span><b>−${gbp(S.owed)}</b></li>` : ''}
        ${S.share < 1 ? `<li class="ch-row"><span>Your half</span><b>${gbp(Math.round((S.price - S.costs - S.owed) * S.share))}</b></li>` : ''}
        ${S.per.map((p) => `<li class="ch-row"><div class="ch-l"><span>Capital gains tax: ${who(p)}</span><small>${how(p)}</small></div><b>${p.tax ? '−' + gbp(p.tax) : '£0'}</b></li>`).join('')}
        <li class="ch-row"><b>You keep</b><b class="mi-keep">${gbp(S.keep)}</b></li></ul>
        <p class="small">Gain ${gbp(S.gain)}: the sale price less selling costs, what you paid and improvements${m.relief ? ', and the tax-free part' : ''}. Completing ${fmtDate(m.date)}, in ${tyLabel(S.y)}. Goes into ${esc(dest?.a.name || 'savings')}.</p></section>
      ${alt}
      <section class="card"><div class="stat-row"><div><span>Will it last?</span><b>${pct(O0)} → ${pct(O)}</b></div><div><span>${S.rent ? 'Rent you\u2019d stop getting' : 'Running costs saved'}</span><b>${S.rent ? (rent ? `${gbp(rent / 12)} a month` : '—') : m.run ? `${gbp(m.run / 12)} a month` : '—'}</b></div></div>
        <p class="small">${S.rent ? 'Your plan doesn\u2019t count rent as income, so selling only adds what you keep.' : 'Your plan adds what you keep and, from the sale, spends less by the running costs you\u2019d stop paying.'} Inheritance tax barely changes: the property becomes cash or investments.</p></section>
      <div class="buttons pad"><button data-act="miEdit" data-id="${m.id}">Change the figures</button></div>
      <p class="foot pad">Capital gains tax on UK property must be reported and paid within 60 days of completion. Rates for 2026/27: 18% within your unused basic-rate band and 24% above, after £3,000 tax-free each. Your income that year is what you entered, or your plan's${S.per.some((p) => p.who === 'them') ? `; ${nm()}'s from what you enter` : ''}. A guide, not advice: check with an accountant before you sell.</p>`;
  };

  // ---------- delaying the State Pension
  api.deferView = () => {
    const c = cfg(), kept = +c.defer || 0;
    const pick = +(sessionStorage.getItem('odDefer') ?? kept);
    const head = `<header><a href="#/odds/state" class="back">‹ If the State Pension changes</a><a class="link" href="#/help/pensions">Help</a></header><h1 class="pad">Delay your State Pension?</h1><p class="pad al-sub">A bigger pension later, for less now</p>`;
    if (!dob()) return `${head}<section class="card al-first"><p class="small">Add your date of birth first.</p></section>`;
    const today = todayISO(), T = targetPlan(L(), today, dob(), { defer: 0 });
    const first = T.rows.find((r) => r.state > 0);
    if (!first) return `${head}<section class="card al-first"><p class="small">Add your State Pension on Retirement › Pensions first.</p></section>`;
    const full = T.rows[T.rows.indexOf(first) + 1] || first;
    const yearly = Math.round(full.state / full.k / Math.max(full.frac, 0.01)), age0 = first.age;
    const R = api.oddsJob ? api.oddsJob('defer', { runs: 300 }) : null;
    const me = lifePeople(L()).me;
    const seg = `<div class="seg small od-seg" role="radiogroup" aria-label="When to start it">${[0, 1, 2, 3].map((n) => `<button role="radio" aria-checked="${pick === n}" class="${pick === n ? 'on' : ''}" data-act="dfPick" data-v="${n}">${n ? `${age0 + n}` : `At ${age0}`}</button>`).join('')}</div>`;
    const extra = Math.round(yearly * DEFER_RATE * pick), lose = yearly * pick;
    const back = pick ? age0 + pick + Math.ceil(lose / Math.max(1, extra)) : null;
    const ch = back && me ? Math.round(chanceReach(me, today, back) * 100) : null;
    const odd = R && !R.error ? R.ways.find((x) => x.n === pick) : null;
    const note = !pick ? `Claiming at ${age0}, your State Pension age.` : `Breaks even about ${back - age0 - pick} years after you start it.${odd && R.ways[0] && !odd.needDob ? (odd.pct >= R.ways[0].pct ? ' Your odds hold up: your pots carry the gap.' : ' Your odds fall a little: the pots pay for the wait.') : ''}`;
    return `${head}<section class="card al-first">${seg}
      <div class="od-stats"><div><small>Your State Pension</small><b>${gbp(yearly + extra)}</b><small>a year, in today's money</small></div>
      <div><small>You give up</small><b>${pick ? gbp(lose) : '—'}</b><small>while you wait</small></div>
      <div><small>Pays back by</small><b>${back || '—'}</b><small>${ch != null ? `${ch}% chance you reach it` : ''}</small></div>
      <div><small>Will it last?</small><b>${!R ? '…' : R.error || !odd || odd.needDob ? '—' : odd.pct + '%'}</b><small>as long as you live</small></div></div>
      <p class="small">${note}</p>
      ${pick === kept ? (kept ? '<p class="bill-ok">✓ This is in your plan.</p>' : '') : `<button class="primary wide" data-act="dfKeep" data-v="${pick}">${pick ? `Use ${pick} year${pick === 1 ? '' : 's'} later in my plan` : 'Claim at State Pension age in my plan'}</button>`}</section>
      ${!R ? `<section class="card od-busy" aria-live="polite"><span class="od-spin" aria-hidden="true"></span><span>Working out your odds for each…</span></section>` : ''}
      <section class="card"><b>How it works</b><p class="small">For every 9 weeks you put off claiming, your State Pension goes up by 1%: just under 5.8% for each year. The extra is yours for life and is taxed like the rest. While you wait, your plan takes more from your pots to make up your target. The extra rises with prices each year, not with the triple lock.</p></section>
      <p class="foot pad">Tried on the same futures as Will it last?, for as long as you live, from the life tables. This is for your State Pension; ${coupleOn(L()) ? `${nm()}'s isn't changed. ` : ''}Check gov.uk before deciding: deferring can affect Pension Credit and some other benefits.</p>`;
  };
  actions.dfPick = (el) => { sessionStorage.setItem('odDefer', el.dataset.v); api.render(); };
  actions.dfKeep = (el) => { save({ defer: +el.dataset.v || 0 }); sessionStorage.removeItem('odDefer'); api.toast(+el.dataset.v ? 'Your plan now claims it later' : 'Your plan claims it at State Pension age'); };

  // ---------- how your target compares
  api.standardsView = () => {
    const c = cfg(), two = coupleOn(L()), yearly = Math.round((c.monthly || 0) * 12);
    const S = two ? RLS.two : RLS.one, place = rlsPlace(yearly, two ? 'two' : 'one');
    const max = Math.max(S.comfortable, yearly) * 1.12;
    const bar = (label, v, cls) => `<div class="rl-row"><span>${label}</span><b>${gbp(v)}</b></div><div class="rl-bar" aria-hidden="true"><i class="${cls}" style="width:${Math.min(100, (v / max) * 100).toFixed(1)}%"></i></div>`;
    const bars = [...Object.keys(RLS_NAMES).map((k) => [RLS_NAMES[k], S[k], 'rl-' + k]), ['Your target', yearly, 'rl-you']].sort((a, b) => a[1] - b[1]).map((x) => bar(...x)).join('');
    const after = two ? Math.round(yearly * ((coupleSettings(L()).after ?? 67) / 100)) : 0;
    const p1 = two ? rlsPlace(after, 'one') : null;
    return `<header><a href="#/target" class="back">‹ Plan</a><a class="link" href="#/help/pensions">Help</a></header><h1 class="pad">How your target compares</h1><p class="pad al-sub">Against the Retirement Living Standards</p>
      <section class="card al-first ch-top"><small>Your target${two ? ', for two of you' : ''}</small><b>${gbp(yearly)} a year</b><p class="small">${gbp(c.monthly)} a month after tax: ${place.text}.</p>${bars}</section>
      ${two ? `<section class="card"><b>If one of you is on your own</b><p class="small">Your plan spends ${coupleSettings(L()).after ?? 67}%, <b>${gbp(after)} a year</b>, after one of you dies: ${p1.text} for one person (moderate ${gbp(RLS.one.moderate)}, comfortable ${gbp(RLS.one.comfortable)}).</p></section>` : ''}
      <section class="card"><b>What the standards include</b><p class="small">Spending after tax on food, bills, transport, holidays, social life and helping family, agreed by groups of people across the UK. They assume no rent or mortgage to pay, so add those if you have them.</p></section>
      <p class="foot pad">From Pensions UK's Retirement Living Standards ${RLS.year}, worked out by Loughborough University. ${two ? 'Two-person' : 'One-person'} household figures${two ? ', as you plan as a couple' : ''}. A guide to what others spend, not a target for you: your own costs plan is the better guide.</p>`;
  };
}
