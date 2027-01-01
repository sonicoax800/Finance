// Investments and valuations: holdings, securities, prices, capital gains, pension allowance.
import {
  uid, fmt, fmtWhole, fmtDate, todayISO, parseMoney, accountById, currencyOf, toBase, ACCOUNT_TYPES, taxYearOf, taxYearLabel,
  taxYearsWithData, isTaxFree, categoryTax,
} from './ledger.js';
import {
  INV_ACTIONS, SEC_KINDS, holdings, hasHoldings, valueOf, isValued, latestValuation, valueSeries, priceOn, cgtReport,
  pensionAllowance, pensionContributions, annualAllowance,
} from './invest.js';
import { multiLine, monthLabel, symbol } from './charts.js';
import { ASSET_CLASSES, assetOf } from './portfolio.js';

export function installInvest(api) {
  const { esc, $, $$, actions, views } = api;
  const L = () => api.L;
  const secName = (id) => L().securities.find((s) => s.id === id)?.name || 'Unknown';
  const secShort = (id) => { const s = L().securities.find((x) => x.id === id); return s ? (s.ticker || s.name) : '?'; };
  const money4 = (v, cur = 'GBP') => new Intl.NumberFormat('en-GB', { style: 'currency', currency: cur, minimumFractionDigits: 2, maximumFractionDigits: 4 }).format(v);
  const units = (u) => (+u).toLocaleString('en-GB', { maximumFractionDigits: 4 });
  const pct = (a, b) => (b ? `${a >= 0 ? '+' : ''}${((a / b) * 100).toFixed(1)}%` : '');

  api.invLabel = (t) => {
    const i = t.inv;
    if (['buy', 'sell', 'reinvest', 'sharesIn', 'sharesOut'].includes(i.action)) return `${INV_ACTIONS[i.action]} ${units(i.units)} × ${secShort(i.security)}${i.price ? ` @ ${money4(i.price, currencyOf(L(), t.account))}` : ''}`;
    return `${INV_ACTIONS[i.action]}${i.security ? ' · ' + secShort(i.security) : ''}`;
  };

  // ---------------- account panels
  api.accountPanels.push((a) => {
    const l = L(), today = todayISO();
    const cur = currencyOf(l, a.id);
    if (a.type === 'pension' && !hasHoldings(l, a.id)) return `<a class="notice" href="#/pension/${a.id}"><b>Valuations, growth and pension details</b><span>Open</span></a>`;
    const hold = hasHoldings(l, a.id), hasVals = l.valuations.some((v) => v.account === a.id);
    if (!hold && !hasVals && a.type === 'isa') return /cash|fix|saver|easy|bond|notice|regular|lifetime/i.test(a.name) ? '' : `<section class="card panel slim"><p class="small">Stocks and shares ISA? <a href="#" data-act="addShares" data-id="${a.id}">Add the shares you hold</a> to track them, or <a href="#" data-act="valNew" data-id="${a.id}">add a valuation</a>.</p></section>`;
    if (hold || (!hasVals && a.type === 'investment')) {
      const hs = holdings(l, a.id, today);
      const hv = hs.reduce((s, h) => s + h.value, 0), hc = hs.reduce((s, h) => s + h.cost, 0);
      const cash = valueOf(l, a.id, today) - hv;
      return `<section class="card panel">
        <div class="report-head"><h2>Holdings</h2><a class="link" href="#/securities">Prices</a></div>
        ${hs.length ? `<div class="stat-row"><div><span>Holdings</span><b>${fmt(hv, cur)}</b></div><div><span>Cash</span><b>${fmt(cash, cur)}</b></div><div><span>Gain</span><b class="${hv - hc < 0 ? 'neg' : 'pos'}">${fmt(hv - hc, cur)}</b></div></div>
          <table class="tbl hold"><thead><tr><th>Holding</th><th>Value</th><th>Gain</th></tr></thead><tbody>
          ${hs.map((h) => `<tr data-act="goSec" data-id="${h.security}"><td><b>${esc(h.sec?.name || '?')}</b><small>${units(h.units)} units${h.price != null ? ` @ ${money4(h.price, cur)}` : ''}${h.priceDate ? ` · ${fmtDate(h.priceDate)}` : ''}</small></td>
            <td>${fmt(h.value, cur)}</td><td class="${h.gain < 0 ? 'neg' : 'pos'}">${fmt(h.gain, cur)}<small>${pct(h.gain, h.cost)}</small></td></tr>`).join('')}
          </tbody></table>` : '<p class="small">Add the shares you hold (the share, how many, and what you paid) to track their value and gains. Use Buy for new purchases paid from the account\'s cash.</p>'}
        <div class="btn-row"><button data-act="addShares" data-id="${a.id}">Add shares I hold</button><button data-act="invNew" data-id="${a.id}" data-a="buy">Buy</button><button data-act="invNew" data-id="${a.id}" data-a="sell">Sell</button><button data-act="invNew" data-id="${a.id}" data-a="div">Dividend</button><button data-act="invNew" data-id="${a.id}" data-a="">More…</button></div>
        ${!hasHoldings(l, a.id) ? `<p class="foot">Prefer to just record what it's worth? <a href="#" data-act="valNew" data-id="${a.id}">Add a valuation</a> instead.</p>` : ''}
      </section>`;
    }
    if (!hasVals && !['pension', 'property', 'vehicle'].includes(a.type)) return '';
    const vals = l.valuations.filter((v) => v.account === a.id).sort((x, y) => y.date.localeCompare(x.date));
    const lv = vals[0];
    const series = valueSeries(l, a.id, today);
    const last = series[series.length - 1];
    const growth = last ? last.value - last.paid : 0;
    return `<section class="card panel">
      <div class="report-head"><h2>Valuations</h2><button class="link" data-act="valNew" data-id="${a.id}">＋ Add</button></div>
      ${lv ? `<div class="stat-row"><div><span>Latest valuation</span><b>${fmt(lv.value, cur)}</b><small class="small">${fmtDate(lv.date)}</small></div>
        <div><span>${vals.length ? 'Starting value + paid in' : 'Paid in'}</span><b>${fmt(last?.paid || 0, cur)}</b></div><div><span>Growth</span><b class="${growth < 0 ? 'neg' : 'pos'}">${fmt(growth, cur)}</b></div></div>
        ${series.length > 1 ? `<div class="legend"><span><i style="background:var(--series-in)"></i>Value</span><span><i style="background:var(--series-out)"></i>Starting value + paid in</span></div>
          ${api.chart((h) => multiLine(h, series.map((p) => monthLabel(p.month, series.length > 13).replace(/ 20(\d\d)/, ' ’$1')), [{ name: 'Value', color: 'var(--series-in)', values: series.map((p) => p.value) }, { name: 'Paid in', color: 'var(--series-out)', values: series.map((p) => p.paid) }], { tips: series.map((p) => monthLabel(p.month)) }))}` : ''}
        <details class="vals"><summary>All valuations (${vals.length})</summary><ul class="list">${vals.map((v) => `<li><a href="#" class="row" data-act="valEdit" data-id="${v.id}"><span>${fmtDate(v.date)}</span><span class="amt">${fmt(v.value, cur)}</span></a></li>`).join('')}</ul></details>`
        : `<p class="small">Record what ${esc(a.name)} is worth from a statement or the provider's website. The app keeps the history, adds money you pay in after each valuation, and works out your growth.</p>`}
      ${a.type === 'pension' ? `<label class="check"><input type="checkbox" data-act="setRas" data-id="${a.id}" ${a.ras ? 'checked' : ''}> Payments I make get basic-rate tax relief added by the provider (relief at source, as with most personal pensions and SIPPs)</label>` : ''}
      ${a.type === 'pension' && !hasHoldings(l, a.id) ? `<p class="foot">Want to track the individual funds instead? <a href="#" data-act="invNew" data-id="${a.id}" data-a="buy">Record a purchase</a>.</p>` : ''}
    </section>`;
  });
  actions.goSec = (el) => { location.hash = '#/security/' + el.dataset.id; };
  actions.setRas = (el) => api.store.apply({ type: 'upsertAccount', account: { ...accountById(L(), el.dataset.id), ras: el.checked } });

  // ---------------- valuations
  const valForm = (v, isNew) => {
    const a = accountById(L(), v.account);
    const wrap = api.modal(isNew ? 'Add valuation' : 'Edit valuation', `<form class="form">
      <p class="small">What ${esc(a.name)} was worth on a given date, for example from your annual statement or the provider's website.</p>
      <label class="big"><span class="cur-sym">${symbol(currencyOf(L(), a.id))}</span><input name="value" inputmode="decimal" required value="${v.value != null ? (v.value / 100).toFixed(2) : ''}" placeholder="0.00"></label>
      <label><span>Date</span><input type="date" name="date" required value="${esc(v.date)}"></label>
      <label><span>Note</span><input name="note" value="${esc(v.note || '')}" placeholder="e.g. Annual statement"></label>
      <div class="buttons">${isNew ? '' : '<button type="button" class="danger" data-del>Delete</button>'}<button class="primary">Save</button></div></form>`);
    const form = $('form', wrap);
    setTimeout(() => form.value.focus(), 50);
    $('[data-del]', form)?.addEventListener('click', () => { if (confirm('Delete this valuation?')) { api.store.apply({ type: 'deleteValuation', id: v.id }); api.closeModal(); } });
    form.addEventListener('submit', (e) => {
      e.preventDefault();
      const val = parseMoney(form.value.value);
      if (val === null) { alert('Enter a value'); return; }
      api.store.apply({ type: 'upsertValuation', valuation: { ...v, value: val, date: form.date.value, note: form.note.value.trim() } });
      api.closeModal();
    });
  };
  actions.valNew = (el) => valForm({ id: uid('v'), account: el.dataset.id, date: todayISO(), value: null }, true);
  actions.valEdit = (el) => valForm({ ...L().valuations.find((v) => v.id === el.dataset.id) }, false);

  // ---------------- investment transactions
  const secOptions = (sel) => `<option value="">Choose…</option>${L().securities.map((s) => `<option value="${s.id}" ${s.id === sel ? 'selected' : ''}>${esc(s.name)}${s.ticker ? ' (' + esc(s.ticker) + ')' : ''}</option>`).join('')}<option value="__new">＋ New investment…</option>`;
  const catFor = (name, tax) => {
    const l = L();
    let c = l.categories.find((x) => x.name.toLowerCase() === name.toLowerCase());
    if (!c) { c = { id: uid('c'), name, tax }; api.store.apply({ type: 'upsertCategory', category: c }); }
    return c.id;
  };
  function invForm(t, isNew) {
    const a = accountById(L(), t.account);
    const cur = currencyOf(L(), a.id);
    const i = t.inv || { action: '' };
    const wrap = api.modal(isNew ? 'Investment transaction' : 'Edit investment transaction', `<form class="form inv-form" data-action="${i.action}">
      <label><span>What happened</span><select name="action" required><option value="">Choose…</option>${Object.entries(INV_ACTIONS).map(([k, v]) => `<option value="${k}" ${k === i.action ? 'selected' : ''}>${v}</option>`).join('')}</select></label>
      <label class="f-sec"><span>Investment</span><select name="security">${secOptions(i.security)}</select></label>
      <label><span>Date</span><input type="date" name="date" required value="${esc(t.date)}"></label>
      <div class="two f-units"><label><span>Units</span><input name="units" inputmode="decimal" value="${i.units ?? ''}"></label>
        <label><span>Price per unit (${symbol(cur)})</span><input name="price" inputmode="decimal" value="${i.price ?? ''}"></label></div>
      <label class="f-fees"><span>Fees and charges (${symbol(cur)})</span><input name="fees" inputmode="decimal" value="${i.fees ? (i.fees / 100).toFixed(2) : ''}"></label>
      <label class="f-cost"><span>Original cost of these units (${symbol(cur)})</span><input name="cost" inputmode="decimal" value="${i.cost != null ? (i.cost / 100).toFixed(2) : ''}"></label>
      <label class="f-amt"><span>Amount (${symbol(cur)})</span><input name="amount" inputmode="decimal" value="${['div', 'interest', 'fee'].includes(i.action) ? (Math.abs(t.amount) / 100).toFixed(2) : ''}"></label>
      <p class="inv-total"></p>
      <label><span>Memo</span><input name="memo" value="${esc(t.memo || '')}"></label>
      <div class="buttons">${isNew ? '' : '<button type="button" class="danger" data-del>Delete</button>'}<button class="primary">Save</button></div></form>`);
    const form = $('form', wrap);
    const calc = () => {
      const act = form.action.value; form.dataset.action = act;
      const u = parseFloat(form.units.value) || 0, p = parseFloat(form.price.value) || 0, f = parseMoney(form.fees.value) || 0;
      let txt = '';
      if (act === 'buy') txt = `Total paid from the account's cash: ${fmt(Math.round(u * p * 100) + f, cur)}`;
      if (act === 'sell') txt = `Proceeds into the account's cash: ${fmt(Math.round(u * p * 100) - f, cur)}`;
      if (act === 'reinvest') txt = `Dividend reinvested: ${fmt(Math.round(u * p * 100), cur)}`;
      $('.inv-total', form).textContent = txt;
    };
    ['action', 'units', 'price', 'fees'].forEach((n) => form[n].addEventListener('input', calc));
    form.action.addEventListener('change', calc);
    form.security.addEventListener('change', () => { if (form.security.value === '__new') newSecurity((id) => { form.security.innerHTML = secOptions(id); }); });
    calc();
    $('[data-del]', form)?.addEventListener('click', () => { if (confirm('Delete this transaction?')) { api.store.apply({ type: 'deleteTxn', id: t.id }); api.closeModal(); } });
    form.addEventListener('submit', (e) => {
      e.preventDefault();
      const act = form.action.value;
      if (!act) { alert('Choose what happened'); return; }
      const sec = form.security.value && form.security.value !== '__new' ? form.security.value : null;
      const u = parseFloat(form.units.value) || 0, p = parseFloat(form.price.value) || 0, f = parseMoney(form.fees.value) || 0;
      const needsSec = act !== 'fee' && act !== 'interest';
      if (needsSec && !sec) { alert('Choose the investment'); return; }
      const inv = { action: act, security: sec };
      let amount = 0, category = null, payee = sec ? secName(sec) : '';
      if (['buy', 'sell', 'reinvest', 'sharesIn', 'sharesOut'].includes(act)) {
        if (!u) { alert('Enter the number of units'); return; }
        inv.units = u; inv.price = p || null;
      }
      if (act === 'buy') { if (!p) { alert('Enter the price'); return; } amount = -(Math.round(u * p * 100) + f); inv.fees = f; }
      if (act === 'sell') { if (!p) { alert('Enter the price'); return; } amount = Math.round(u * p * 100) - f; inv.fees = f; }
      if (act === 'reinvest') { if (!p) { alert('Enter the price'); return; } inv.income = Math.round(u * p * 100); category = catFor('Dividends', 'dividend'); }
      if (act === 'sharesIn') { inv.cost = parseMoney(form.cost.value) ?? Math.round(u * p * 100); }
      if (['div', 'interest', 'fee'].includes(act)) {
        const v = Math.abs(parseMoney(form.amount.value) || 0);
        if (!v) { alert('Enter the amount'); return; }
        amount = act === 'fee' ? -v : v;
        category = act === 'div' ? catFor('Dividends', 'dividend') : act === 'interest' ? catFor('Interest', 'interest') : catFor('Investment fees', null);
        if (act === 'fee') payee = payee || 'Fees';
      }
      api.store.apply({ type: 'upsertTxn', txn: { ...t, date: form.date.value, amount, category, payee, memo: form.memo.value.trim(), inv, to: null, cleared: true } });
      api.closeModal();
    });
  }
  actions.invNew = (el) => invForm({ id: uid('t'), account: el.dataset.id, date: todayISO(), inv: { action: el.dataset.a || '' } }, true);
  api.openInvTxn = (id) => invForm({ ...L().transactions.find((t) => t.id === id) }, false);

  function newSecurity(done, existing = null) {
    const s = existing || { id: uid('s'), name: '', ticker: '', isin: '', kind: 'fund', pence: false };
    const prev = $('.modal');
    if (prev) prev.style.display = 'none';
    const wrap = document.createElement('div');
    wrap.className = 'modal';
    wrap.innerHTML = `<div class="sheet"><div class="sheet-head"><button class="link" data-x>Cancel</button><h3>${existing ? 'Edit investment' : 'New investment'}</h3><span></span></div>
      <form class="form">
        <label><span>Name</span><input name="name" required value="${esc(s.name)}" placeholder="e.g. Vanguard FTSE Global All Cap"></label>
        <div class="two"><label><span>Share code</span><input name="ticker" value="${esc(s.ticker)}" placeholder="e.g. SMWH"></label><label><span>ISIN</span><input name="isin" value="${esc(s.isin)}" placeholder="e.g. GB00BD3RZ582"></label></div>
        <label><span>Type</span><select name="kind">${Object.entries(SEC_KINDS).map(([k, v]) => `<option value="${k}" ${k === s.kind ? 'selected' : ''}>${v}</option>`).join('')}</select></label>
        <label><span>Mostly invested in</span><select name="asset">${Object.entries(ASSET_CLASSES).map(([k, v]) => `<option value="${k}" ${k === assetOf(s) ? 'selected' : ''}>${v}</option>`).join('')}</select></label>
        <label><span>Ongoing charge (OCF), % a year (optional)</span><input name="ocf" inputmode="decimal" value="${s.ocf ?? ''}" placeholder="from the fund's factsheet, e.g. 0.22"></label>
        <label class="check"><input type="checkbox" name="pence" ${s.pence ? 'checked' : ''}> Fetched prices are in pence (GBX), as many London-listed shares are</label>
        <div class="buttons"><button class="primary">Save</button></div></form></div>`;
    document.body.appendChild(wrap);
    const form = $('form', wrap);
    const close = () => { wrap.remove(); if (prev) prev.style.display = ''; };
    $('[data-x]', wrap).addEventListener('click', () => { close(); done(null); });
    form.addEventListener('submit', (e) => {
      e.preventDefault();
      const rec = { ...s, name: form.name.value.trim(), ticker: form.ticker.value.trim().toUpperCase(), isin: form.isin.value.trim().toUpperCase(), kind: form.kind.value, asset: form.asset.value, pence: form.pence.checked, ocf: form.ocf.value.trim() !== '' && isFinite(+form.ocf.value) ? Math.max(0, +form.ocf.value) : undefined };
      api.store.apply({ type: 'upsertSecurity', security: rec });
      close(); done(rec.id);
    });
    setTimeout(() => form.name.focus(), 50);
  }

  // ---------------- securities & prices
  views.securities = () => {
    const l = L(), today = todayISO();
    const held = new Map();
    for (const a of l.accounts) for (const h of holdings(l, a.id, today)) held.set(h.security, (held.get(h.security) || 0) + h.units);
    return `${api.investTabs('price')}
      <section class="card">
        <p class="small">Prices value your holdings. Enter them by hand, paste them from a spreadsheet, or fetch them automatically if you've added a price service key in Settings.</p>
        <div class="btn-row"><button class="primary" data-act="pricesManual">Enter today's prices</button><button data-act="pricesCsv">Import prices (CSV)</button>${l.settings?.avKey || l.settings?.eodKey ? '<button data-act="pricesFetch">Fetch prices</button>' : ''}</div>
      </section>
      <ul class="list">${l.securities.map((s) => { const p = priceOn(l, s.id); return `<li><a class="row" href="#/security/${s.id}"><span class="p"><b>${esc(s.name)}</b><small>${esc([s.ticker, s.isin].filter(Boolean).join(' · ') || SEC_KINDS[s.kind])}${held.get(s.id) ? ' · ' + units(held.get(s.id)) + ' units held' : ''}</small></span>
        <span class="a"><b>${p ? money4(p.price) : '—'}</b><small>${p ? fmtDate(p.date) : 'No price'}</small>${(() => { const st = l.settings?.priceStatus?.[s.id]; return st && !st.ok ? `<small class="rv-off">${st.why === 'notfound' ? `Not found as ${esc(st.symbol || s.ticker)}` : st.why === 'limit' ? 'Daily limit reached' : st.why === 'key' ? 'Key not accepted' : 'No connection'}</small>` : !s.ticker && !s.isin ? '<small class="rv-off">No share code</small>' : ''; })()}</span></a></li>`; }).join('') || '<li class="empty">No investments yet. They are added when you record a purchase.</li>'}</ul>
      <button class="wide" data-act="secAdd">＋ Add an investment</button>`;
  };
  actions.secAdd = () => newSecurity(() => api.render());
  views.security = (id) => {
    const l = L(), s = l.securities.find((x) => x.id === id);
    if (!s) return '<p class="pad">Not found.</p>';
    const prices = l.prices.filter((p) => p.security === id).sort((a, b) => b.date.localeCompare(a.date));
    const txns = l.transactions.filter((t) => t.inv?.security === id).sort((a, b) => b.date.localeCompare(a.date));
    const days = api.chartDays(), from = days ? new Date(Date.now() - days * 86400000).toISOString().slice(0, 10) : '';
    const asc = [...prices].reverse(), before = from ? asc.filter((p) => p.date < from).pop() : null;
    const ser = api.thin([...(before ? [before] : []), ...asc.filter((p) => p.date >= from)], 300, (p) => p.date);
    const hist = l.settings?.priceHistory?.[id];
    return `<header><a href="#/securities" class="back">‹ Investments</a><button class="link" data-act="secEdit" data-id="${id}">Edit</button></header>
      <h1 class="pad">${esc(s.name)}</h1>
      <section class="card"><p class="small">${esc([s.ticker, s.isin, SEC_KINDS[s.kind]].filter(Boolean).join(' · '))}</p>
        ${ser.length > 1 ? `<div class="legend"><span><i style="background:var(--series-line)"></i>Price</span></div>${api.chart((h) => multiLine(h, ser.map((p) => api.axisDate(p.date, days)), [{ name: 'Price', color: 'var(--series-line)', values: ser.map((p) => Math.round(p.price * 100)) }], { tips: ser.map((p) => fmtDate(p.date)) }))}` : prices.length ? '<p class="small">No prices in this period.</p>' : ''}
        ${api.shareValueChart ? api.shareValueChart(id) : ''}
        ${prices.length > 1 ? api.periodSeg() : ''}
        <p class="small">${prices.length ? `Prices saved from ${fmtDate(prices[prices.length - 1].date)}${(() => { const d = prices.filter((p) => !p.weekly); return hist?.weeks && d.length ? `: weekly until ${fmtDate(d[d.length - 1].date)}, then daily` : ''; })()}. Every price is kept.` : ''}</p>
        ${l.accounts.some((a) => !a.closed && holdings(l, a.id).some((h) => h.security === id && h.units > 1e-9)) ? `<a class="btn primary wide-btn sw-open" href="#/sell/${id}">If you sold… the tax before you sell</a>` : ''}
        <button data-act="priceAdd" data-id="${id}">＋ Add a price</button>${s.ticker && l.settings?.avKey ? ` <button data-act="secFetch" data-id="${id}">Update price</button>${hist && !hist.none ? '' : ` <button data-act="histFetch" data-id="${id}">Get older prices</button>`}` : ''}</section>
      <div class="period-head"><h2>Prices</h2><span>${prices.length}</span></div>
      <ul class="list">${prices.slice(0, 60).map((p) => `<li><a href="#" class="row" data-act="priceDel" data-id="${id}" data-d="${p.date}"><span>${fmtDate(p.date)}</span><span class="amt">${money4(p.price)}</span></a></li>`).join('') || '<li class="empty">No prices yet</li>'}</ul>
      <div class="period-head"><h2>Transactions</h2><span>${txns.length}</span></div>
      <ul class="list reg">${txns.map((t) => api.resultRow({ txn: t, amount: t.amount, account: t.account })).join('') || '<li class="empty">None</li>'}</ul>
      <p class="pad small"><a href="#/history/s~${id}">History of changes to this investment</a></p>`;
  };
  actions.secFetch = async (el) => { api.toast('Getting prices…'); const r = await fetchShares({ only: [el.dataset.id] }); if (r.fail?.length) alert('No price found for ' + r.fail.join(', ') + '. Check its code in Edit.'); };
  actions.secEdit = (el) => newSecurity(() => api.render(), { ...L().securities.find((s) => s.id === el.dataset.id) });
  actions.priceAdd = (el) => {
    const wrap = api.modal('Add a price', `<form class="form"><label><span>Date</span><input type="date" name="date" value="${todayISO()}" required></label>
      <label><span>Price per unit</span><input name="price" inputmode="decimal" required></label><div class="buttons"><button class="primary">Save</button></div></form>`);
    const form = $('form', wrap);
    form.addEventListener('submit', (e) => { e.preventDefault(); const p = parseFloat(form.price.value); if (!(p > 0)) return; api.store.apply({ type: 'setPrices', prices: [{ security: el.dataset.id, date: form.date.value, price: p }] }); api.closeModal(); });
  };
  actions.priceDel = (el) => { if (confirm(`Delete the price for ${fmtDate(el.dataset.d)}?`)) api.store.apply({ type: 'deletePrice', security: el.dataset.id, date: el.dataset.d }); };
  actions.pricesManual = () => {
    const l = L(), today = todayISO();
    const wrap = api.modal("Today's prices", `<form class="form"><label><span>Date</span><input type="date" name="date" value="${today}"></label>
      ${l.securities.map((s) => { const p = priceOn(l, s.id); return `<label><span>${esc(s.name)}${p ? ` (last ${money4(p.price)}, ${fmtDate(p.date)})` : ''}</span><input inputmode="decimal" data-sec="${s.id}" placeholder="Price per unit"></label>`; }).join('')}
      <div class="buttons"><button class="primary">Save prices</button></div></form>`);
    const form = $('form', wrap);
    form.addEventListener('submit', (e) => {
      e.preventDefault();
      const prices = $$('[data-sec]', form).map((i) => ({ security: i.dataset.sec, date: form.date.value, price: parseFloat(i.value) })).filter((p) => p.price > 0);
      if (prices.length) api.store.apply({ type: 'setPrices', prices });
      api.closeModal(); api.toast(`${prices.length} price${prices.length === 1 ? '' : 's'} saved`);
    });
  };
  actions.pricesCsv = () => {
    const wrap = api.modal('Import prices', `<form class="form"><p class="small">A CSV or a pasted list with a name, ticker or ISIN, a price, and optionally a date (day/month/year). One investment per line, for example:<br><code>VWRL.LON, 104.32, 20/12/2026</code></p>
      <input type="file" name="file" accept=".csv,text/csv,text/plain"><label><span>Or paste here</span><textarea name="text" rows="5"></textarea></label>
      <div class="buttons"><button class="primary">Import</button></div></form>`);
    const form = $('form', wrap);
    form.addEventListener('submit', async (e) => {
      e.preventDefault();
      const text = form.file.files[0] ? await api.decodeFile(form.file.files[0]) : form.text.value;
      const l = L(), today = todayISO(), out = [], miss = [];
      for (const line of text.split(/\r?\n/)) {
        const cells = line.split(/[,;\t]/).map((c) => c.trim().replace(/^"|"$/g, ''));
        if (cells.length < 2) continue;
        const key = cells[0].toUpperCase();
        const s = l.securities.find((x) => [x.ticker, x.isin, x.name.toUpperCase()].includes(key));
        const price = parseFloat(cells[1].replace(/[£$€,]/g, ''));
        if (!s || !(price > 0)) { if (cells[0] && !/name|ticker|isin|security/i.test(cells[0])) miss.push(cells[0]); continue; }
        const d = cells[2] ? (cells[2].match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})$/) ? cells[2].replace(/^(\d{1,2})\/(\d{1,2})\/(\d{4})$/, (m, a, b, c) => `${c}-${b.padStart(2, '0')}-${a.padStart(2, '0')}`) : cells[2]) : today;
        out.push({ security: s.id, date: d, price });
      }
      if (out.length) api.store.apply({ type: 'setPrices', prices: out });
      api.closeModal();
      alert(`${out.length} price${out.length === 1 ? '' : 's'} imported.${miss.length ? `\nNot matched: ${miss.slice(0, 8).join(', ')}` : ''}`);
    });
  };
  // ---------- share prices from Alpha Vantage: only each share's code is sent, never your holdings
  // A London code on its own (SMWH) is looked up as SMWH.LON. London prices come in pence, so each
  // price is checked against the last one known (or what you paid) and converted when needed.
  // SMWH or SMWH.L → SMWH.LON (Alpha Vantage's name for London); others as given
  const avSymbol = (x) => { const t = String(x.ticker).trim().toUpperCase().replace(/^LON:/, ''); return /\.(L|LSE)$/.test(t) ? t.replace(/\.(L|LSE)$/, '.LON') : t.includes('.') ? t : `${t}.LON`; };
  const heldNow = (l) => { const m = new Map(); for (const a of l.accounts) for (const h of holdings(l, a.id, todayISO())) m.set(h.security, (m.get(h.security) || 0) + h.units); return m; };
  async function fetchShares({ quiet = false, only = null } = {}) {
    const l = L(), key = l.settings?.avKey, today = todayISO();
    if (!key) { if (!quiet) alert('Add a free Alpha Vantage key in Settings › More settings › Share and fund prices first.'); return { out: [], fail: [] }; }
    const held = heldNow(l);
    const list = l.securities.filter((x) => x.ticker && (only ? only.includes(x.id) : held.get(x.id) > 0 || !held.has(x.id)));
    const out = [], fail = [], fixes = [], status = { ...(l.settings?.priceStatus || {}) };
    let limited = false;
    for (const x of list) {
      try {
        if (limited) { fail.push(`${x.ticker} (daily limit reached)`); status[x.id] = { date: today, why: 'limit' }; continue; }
        const r = await fetch(`https://www.alphavantage.co/query?function=TIME_SERIES_DAILY&outputsize=compact&symbol=${encodeURIComponent(avSymbol(x))}&apikey=${encodeURIComponent(key)}`);
        const j = await r.json();
        const ser = j['Time Series (Daily)'];
        if (!ser) {
          const why = j.Note || /rate limit|requests per day|premium/i.test(j.Information || '') ? 'limit' : j['Error Message'] || /invalid api/i.test(j.Information || '') ? (/api ?key/i.test(j.Information || j['Error Message'] || '') ? 'key' : 'notfound') : 'notfound';
          if (why === 'limit') limited = true;
          status[x.id] = { date: today, why, symbol: avSymbol(x) };
          fail.push(`${x.ticker} (${why === 'limit' ? 'daily limit reached' : why === 'key' ? 'the key wasn\'t accepted' : `not found as ${avSymbol(x)}`})`);
          continue;
        }
        status[x.id] = { date: today, ok: true };
        const rows = Object.entries(ser).map(([d, v]) => [d, parseFloat(v['4. close'])]).filter(([, p]) => p > 0).sort((a, b) => a[0].localeCompare(b[0]));
        if (!rows.length) { fail.push(x.ticker); continue; }
        // pence or pounds: whichever is nearer the last price known before these
        const ref = priceOn(l, x.id, rows[0][0])?.price || priceOn(l, x.id)?.price;
        let pence = x.pence ?? avSymbol(x).endsWith('.LON');
        if (ref) { const raw = rows[0][1]; pence = Math.abs(Math.log(raw / 100 / ref)) < Math.abs(Math.log(raw / ref)); }
        if (pence !== !!x.pence) fixes.push({ ...x, pence });
        for (const [d, p] of rows) out.push({ security: x.id, date: d, price: Math.round((pence ? p / 100 : p) * 10000) / 10000 });
      } catch { fail.push(`${x.ticker} (no connection)`); status[x.id] = { date: today, why: 'offline' }; }
    }
    const ops = [];
    if (out.length) ops.push({ type: 'setPrices', prices: out });
    for (const f of fixes) ops.push({ type: 'upsertSecurity', security: f });
    // tried again next time the app opens if any were held back by the limit or a lost connection
    const retry = list.some((x) => ['limit', 'offline'].includes(status[x.id]?.why));
    ops.push({ type: 'setSettings', settings: { priceStatus: status, ...(retry ? {} : { pricesFetched: today }) }, noUndo: true, noAudit: true });
    api.store.apply(...ops);
    return { out, fail, n: list.length - fail.length };
  }
  // ---------- older prices: Alpha Vantage's free weekly closes go back about 20 years. Each share's history is
  // fetched once, and only weeks before its first saved daily price are added, so daily prices are never replaced.
  async function fetchHistory({ quiet = false, only = null, max = 5 } = {}) {
    const l = L(), key = l.settings?.avKey, today = todayISO();
    if (!key) { if (!quiet) alert('Add a free Alpha Vantage key in Settings › More settings › Share and fund prices first.'); return { n: 0, fail: [] }; }
    const done = { ...(l.settings?.priceHistory || {}) };
    const held = heldNow(l);
    const list = l.securities.filter((x) => x.ticker && (only ? only.includes(x.id) : !done[x.id] && (held.get(x.id) > 0 || !held.has(x.id)))).slice(0, only ? 99 : max);
    const out = [], fail = [];
    let n = 0;
    for (const x of list) {
      try {
        const r = await fetch(`https://www.alphavantage.co/query?function=TIME_SERIES_WEEKLY&symbol=${encodeURIComponent(avSymbol(x))}&apikey=${encodeURIComponent(key)}`);
        const j = await r.json();
        const ser = j['Weekly Time Series'];
        if (!ser) { if (j.Note || /rate limit|requests per day|premium/i.test(j.Information || '')) { fail.push(`${x.ticker} (daily limit reached)`); break; } fail.push(x.ticker); done[x.id] = { date: today, none: true }; continue; }
        const mine = l.prices.filter((p) => p.security === x.id).map((p) => p.date).sort();
        const first = mine[0] || '9999';
        const rows = Object.entries(ser).map(([d, v]) => [d, parseFloat(v['4. close'])]).filter(([d, p]) => p > 0 && d < first).sort((a, b) => a[0].localeCompare(b[0]));
        // pence or pounds: the same as the share's daily prices, checked against the first of them where there is one
        let pence = x.pence ?? avSymbol(x).endsWith('.LON');
        const ref = mine.length ? l.prices.find((p) => p.security === x.id && p.date === first)?.price : null;
        const near = Object.entries(ser).map(([d, v]) => [d, parseFloat(v['4. close'])]).filter(([d]) => d <= first).sort((a, b) => b[0].localeCompare(a[0]))[0];
        if (ref && near) pence = Math.abs(Math.log(near[1] / 100 / ref)) < Math.abs(Math.log(near[1] / ref));
        for (const [d, p] of rows) out.push({ security: x.id, date: d, price: Math.round((pence ? p / 100 : p) * 10000) / 10000, weekly: true });
        done[x.id] = { date: today, from: rows[0]?.[0] || first, weeks: rows.length };
        n++;
      } catch { fail.push(`${x.ticker} (no connection)`); }
    }
    const ops = [];
    if (out.length) ops.push({ type: 'setPrices', prices: out });
    ops.push({ type: 'setSettings', settings: { priceHistory: done }, noUndo: true, noAudit: true });
    api.store.apply(...ops);
    return { n, fail, weeks: out.length };
  }
  api.fetchPriceHistory = fetchHistory;
  actions.histFetch = async (el) => {
    api.toast('Getting older prices…');
    const r = await fetchHistory({ only: el.dataset.id ? [el.dataset.id] : null, max: 25 });
    alert(r.n ? `Older prices added for ${r.n} share${r.n === 1 ? '' : 's'}: ${r.weeks.toLocaleString('en-GB')} weekly prices.${r.fail.length ? `\nNot found: ${r.fail.join(', ')}` : ''}` : r.fail.length ? `No older prices: ${r.fail.join(', ')}` : 'All your shares already have their older prices.');
  };
  actions.pricesFetch = async () => {
    const l = L();
    if (!l.settings?.avKey && l.settings?.eodKey) return fundsFetch();
    api.toast('Getting prices…');
    const { n, fail } = await fetchShares();
    if (L().settings?.eodKey) await fundsFetch(true);
    alert(`${n || 0} share price${n === 1 ? '' : 's'} updated, with the last 100 days.${fail.length ? `\nNo price for: ${fail.join(', ')}` : ''}`);
  };
  // once a day, when the app opens: quietly
  api.bootHooks.push(async () => {
    const l = L();
    if (!l.settings?.avKey || l.settings?.autoPrices === false || l.settings?.pricesFetched === todayISO()) return;
    if (!l.securities.some((x) => x.ticker)) return;
    await new Promise((r) => setTimeout(r, 4000));
    const r = await fetchShares({ quiet: true });
    // a few shares' older prices each day, within the free key's 25 lookups
    const left = 25 - (r.out?.length ? new Set(r.out.map((p) => p.security)).size : 0);
    if (left > 5 && !r.fail?.some((f) => /limit/.test(f))) await fetchHistory({ quiet: true, max: 3 });
  });
  api.fetchSharePrices = fetchShares;
  async function fundsFetch(quiet = false) {
    const l = L(), eod = l.settings?.eodKey, today = todayISO();
    const list = l.securities.filter((x) => x.isin && !x.ticker);
    if (!list.length) { if (!quiet) alert('Add an ISIN to your funds first, using Edit on each one.'); return; }
    const out = [], fail = [];
    const since = new Date(Date.now() - 12 * 86400000).toISOString().slice(0, 10);
    for (const x of list) {
      try {
        // only the fund's ISIN is sent
        const r = await fetch(`https://eodhd.com/api/eod/${encodeURIComponent(x.isin)}.EUFUND?api_token=${encodeURIComponent(eod)}&fmt=json&from=${since}`);
        const j = r.ok ? await r.json() : null;
        const q = Array.isArray(j) ? j[j.length - 1] : null;
        const p = q && parseFloat(q.close);
        if (p > 0) out.push({ security: x.id, date: q.date || today, price: x.pence ? p / 100 : p });
        else fail.push(x.isin + (r.status === 402 || r.status === 429 ? ' (limit reached)' : ''));
      } catch { fail.push(x.isin); }
    }
    if (out.length) api.store.apply({ type: 'setPrices', prices: out });
    if (!quiet) alert(`${out.length} fund price${out.length === 1 ? '' : 's'} updated.${fail.length ? `\nNo price for: ${fail.join(', ')}` : ''}`);
  }

  api.moreItems.push({ html: () => `<li><a class="row" href="#/securities"><span>Investments and prices</span><span>${L().securities.length} ›</span></a></li>` });
  api.settingsSections.push(() => `<section class="card"><h2>Share and fund prices</h2>
    <p class="foot">To fetch share prices, get a free key from Alpha Vantage (alphavantage.co) and paste it here. Give each share its code (for London, just the code, such as SMWH). Prices then update once a day when you open the app, with the last 100 days the first time, and every price is kept, so your history keeps growing. Older weekly prices, back about 20 years, are added for a few shares each day. Only each investment's ticker is sent, never your holdings. The free key allows 25 lookups a day. London-listed tickers end in .LON, for example VWRL.LON. Many UK funds (OEICs) aren't covered; use the EODHD key below, or enter or import those prices.</p>
    <label class="rate-in wide-in"><input data-act="setAvKey" placeholder="Alpha Vantage key" value="${esc(L().settings?.avKey || '')}" autocomplete="off"></label>
    <label class="check"><input type="checkbox" data-on="change" data-act="setAutoPrices" ${L().settings?.autoPrices === false ? '' : 'checked'}> Update share prices once a day when I open the app</label>
    <p class="foot">For UK funds (OEICs and unit trusts), a free key from EODHD (eodhd.com) fetches the latest price from each fund's ISIN: only the ISIN is sent. The free key allows 20 lookups a day. Keys are kept with your data in OneDrive.</p>
    <label class="rate-in wide-in"><input data-act="setEodKey" placeholder="EODHD key" value="${esc(L().settings?.eodKey || '')}" autocomplete="off"></label></section>`);
  actions.setEodKey = (el) => { clearTimeout(actions._ek); actions._ek = setTimeout(() => api.store.apply({ type: 'setSettings', settings: { eodKey: el.value.trim() } }), 700); };
  actions.setAutoPrices = (el) => api.store.apply({ type: 'setSettings', settings: { autoPrices: !!el.checked } });
  actions.setAvKey = (el) => { clearTimeout(actions._ak); actions._ak = setTimeout(async () => {
    const key = el.value.trim(), was = L().settings?.avKey;
    api.store.apply({ type: 'setSettings', settings: { avKey: key } });
    if (key && key !== was && L().securities.some((x) => x.ticker)) { api.toast('Getting share prices…'); const r = await fetchShares({ quiet: true }); api.toast(r.fail?.length ? `${r.n || 0} updated; no price for ${r.fail.length}` : `${r.n || 0} share price${r.n === 1 ? '' : 's'} updated`); }
  }, 900); };

  // ---------------- notices
  api.notices.push(() => {
    const l = L(), today = todayISO();
    const out = [];
    const old = new Date(Date.parse(today) - 30 * 86400000).toISOString().slice(0, 10);
    const stale = new Set();
    for (const a of l.accounts) if (!a.closed) for (const h of holdings(l, a.id, today)) if (h.units > 0 && (!h.priceDate || h.priceDate < old)) stale.add(h.security);
    if (stale.size) {
      const st = l.settings?.priceStatus || {};
      const why = (sec) => !sec ? '' : !sec.ticker ? (sec.isin && l.settings?.eodKey ? 'fund price not found' : 'no share code') : !l.settings?.avKey ? 'no price key' : st[sec.id]?.why === 'notfound' ? `not found as ${st[sec.id].symbol || sec.ticker}` : st[sec.id]?.why === 'limit' ? 'daily limit reached' : st[sec.id]?.why === 'key' ? 'key not accepted' : st[sec.id]?.ok ? 'no recent prices' : 'not looked up yet';
      const items = [...stale].map((id) => l.securities.find((x) => x.id === id)).filter(Boolean);
      out.push(`<a class="notice" href="#/securities"><b>${items.length === 1 ? `Update the price of ${esc(items[0].ticker || items[0].name)}: over a month old` : `Update ${items.length} investment prices: over a month old`}</b><span>${items.slice(0, 2).map((x) => (items.length > 1 ? `${esc(x.ticker || x.name)}: ` : '') + why(x)).join('; ')}${items.length > 2 ? '…' : ''}</span></a>`);
    }
    const yearAgo = new Date(Date.parse(today) - 365 * 86400000).toISOString().slice(0, 10);
    for (const a of l.accounts) {
      if (a.closed) continue;
      const v = latestValuation(l, a.id);
      if (v && v.date < yearAgo && !hasHoldings(l, a.id)) out.push(`<a class="notice" href="#/acct/${a.id}"><b>${esc(a.name)}: last valued ${fmtDate(v.date)}</b><span>Update</span></a>`);
    }
    return out.join('');
  });

  // ---------------- Reports › Investments
  api.reportTabs.push({ id: 'invest', label: 'Investments', render: () => {
    const l = L(), today = todayISO();
    const inv = l.accounts.filter((a) => !a.closed && (['investment', 'isa', 'pension', 'property'].includes(a.type) || hasHoldings(l, a.id) || isValued(l, a)));
    const vals = inv.map((a) => ({ a, v: toBase(l, valueOf(l, a.id, today), currencyOf(l, a.id)) })).filter((x) => x.v).sort((x, y) => y.v - x.v);
    const total = vals.reduce((s, x) => s + x.v, 0);
    const kinds = new Map();
    for (const a of inv) for (const h of holdings(l, a.id, today)) { const k = SEC_KINDS[h.sec?.kind] || 'Other'; kinds.set(k, (kinds.get(k) || 0) + toBase(l, h.value, currencyOf(l, a.id))); }
    const years = taxYearsWithData(l, today);
    const chosen = +sessionStorage.getItem('taxYear');
    const y = years.includes(chosen) ? chosen : taxYearOf(today);
    const cg = cgtReport(l, y);
    const mpaa = !!l.settings?.mpaa;
    const pa = pensionAllowance(l, y, { mpaa });
    const contrib = pensionContributions(l, y);
    const max = Math.max(1, ...vals.map((x) => x.v));
    const hbar = (name, v, m, href, of = total) => `<li>${href ? `<a class="hb" href="${href}">` : ''}<span class="hb-name">${esc(name)}</span><span class="hb-val">${fmtWhole(v)}</span><span class="hb-pct">${of ? Math.round((v / of) * 100) : 0}%</span><span class="hb-track"><span class="hb-bar" style="width:${Math.max(1.5, (v / m) * 100).toFixed(1)}%"></span></span>${href ? '</a>' : ''}</li>`;
    return `<section class="card report"><div class="report-head"><h2>Investments and pensions</h2></div>
        <div class="stat-row"><div><span>Total value</span><b>${fmtWhole(total)}</b></div><div><span>Accounts</span><b>${vals.length}</b></div></div>
        ${vals.length ? `<ul class="hbars">${vals.map((x) => hbar(x.a.name, x.v, max, '#/acct/' + x.a.id)).join('')}</ul>` : '<p class="small">Add valuations to pension and property accounts, or record purchases in investment accounts, to see them here.</p>'}
      </section>
      ${api.portfolioCards ? api.portfolioCards() : ''}
      ${kinds.size ? `<section class="card report"><div class="report-head"><h2>By type of holding</h2></div><ul class="hbars">${[...kinds.entries()].sort((a, b) => b[1] - a[1]).map(([k, v]) => hbar(k, v, Math.max(...kinds.values()), null, [...kinds.values()].reduce((x, y) => x + y, 0))).join('')}</ul><p class="foot">Holdings recorded unit by unit only. Cash and valued accounts aren't split by type.</p></section>` : ''}
      <div class="ty-pick pad-row"><span class="small">Tax year</span>
        <select data-act="taxYear" aria-label="Tax year">${years.map((x) => `<option value="${x}" ${x === y ? 'selected' : ''}>${taxYearLabel(x)}</option>`).join('')}</select></div>
      <section class="card report"><div class="report-head"><h2>Capital gains</h2><span class="small">${taxYearLabel(y)}</span></div>
        ${cg.disposals.length ? `<div class="stat-row"><div><span>Gains</span><b>${fmtWhole(cg.gains)}</b></div><div><span>Losses</span><b>${fmtWhole(cg.losses)}</b></div><div><span>Taxable after ${fmtWhole(cg.aea)} exemption</span><b>${fmtWhole(cg.taxable)}</b></div></div>
          <table class="tbl"><thead><tr><th>Sale</th><th>Proceeds</th><th>Cost</th><th>Gain</th></tr></thead><tbody>
          ${cg.disposals.map((d) => `<tr><td>${esc(d.security?.name || '?')}<small>${fmtDate(d.date)} · ${units(d.units)} units · ${d.rules.join(', ')}${d.unmatched ? ' · more sold than held' : ''}</small></td><td>${fmtWhole(d.proceeds)}</td><td>${fmtWhole(d.cost)}</td><td class="${d.gain < 0 ? 'neg' : 'pos'}">${fmtWhole(d.gain)}</td></tr>`).join('')}</tbody></table>`
          : '<p class="small">No sales in accounts included in tax calculations this tax year.</p>'}
        <p class="foot">Uses HMRC's share matching rules: units bought the same day first, then units bought in the next 30 days, then the average cost of the rest (the section 104 pool). ISAs, pensions and accounts marked tax-free are left out.</p>
      </section>
      <section class="card report"><div class="report-head"><h2>Pension annual allowance</h2><span class="small">${taxYearLabel(y)}</span></div>
        ${api.meter('Paid into pensions (gross)', contrib.total, pa.current.allowance, { unit: 'Annual allowance' })}
        ${contrib.rows.length ? `<table class="tbl"><tbody>${contrib.rows.map((r) => `<tr><td>${esc(r.account.name)}${r.ras ? '<small>Your payments plus 25% basic-rate relief</small>' : ''}</td><td>${fmtWhole(r.gross)}</td></tr>`).join('')}</tbody></table>` : ''}
        ${mpaa ? '<p class="small">Money purchase annual allowance applies: £10,000, with no carry forward.</p>' : `<h3>Unused allowance you can carry forward</h3><table class="tbl"><thead><tr><th>Tax year</th><th>Paid in</th><th>Unused</th></tr></thead><tbody>
          ${pa.previous.map((r) => `<tr><td>${taxYearLabel(r.year)}</td><td>${fmtWhole(r.contributions)}</td><td>${fmtWhole(r.unused)}</td></tr>`).join('')}
          <tr class="tot"><td>Available in ${taxYearLabel(y)}</td><td></td><td>${fmtWhole(pa.available)}</td></tr></tbody></table>
          ${pa.expiring > 0 ? `<p class="notice-inline">${fmtWhole(pa.expiring)} unused from ${taxYearLabel(y - 3)} can only be used until 5 April ${y + 1}.</p>` : ''}`}
        <label class="check"><input type="checkbox" data-act="setMpaa" ${mpaa ? 'checked' : ''}> I've flexibly accessed a pension (money purchase annual allowance applies)</label>
        <p class="foot">Counts money paid into accounts of type Pension. The annual allowance is £60,000 from 2023/24 (£40,000 before). Carry forward needs you to have been in a pension scheme in those years. The tapered allowance for high earners isn't modelled. Pension values and contributions only count if they're recorded here.</p>
      </section>`;
  } });
  actions.setMpaa = (el) => api.store.apply({ type: 'setSettings', settings: { mpaa: el.checked } });
}
