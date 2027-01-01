// Add shares you already hold: the share, how many, what you paid and when. Recorded as shares
// moved into an investment account (no cash leaves any account), so holdings, value and gains follow.
import { todayISO, uid, parseMoney, fmtDate } from './ledger.js';
import { holdings, priceOn } from './invest.js';
import { multiLine } from './charts.js';

export function installShares(api) {
  const { esc, $, actions } = api;
  const L = () => api.L;
  const holders = () => L().accounts.filter((a) => !a.closed && ['investment', 'isa'].includes(a.type));

  api.addShares = (acct = null, last = {}) => {
    const hs = holders();
    // the account you last added shares to, if none is given
    const recent = [...L().transactions].reverse().find((t) => t.inv?.action === 'sharesIn' && hs.some((a) => a.id === t.account))?.account;
    const pick = acct || last.account || recent || hs[0]?.id || '__new';
    const wrap = api.modal('Add shares you hold', `<form class="form sh-form" autocomplete="off">
      <label><span>Held in</span><select name="account">${hs.map((a) => `<option value="${a.id}" ${a.id === pick ? 'selected' : ''}>${esc(a.name)}</option>`).join('')}<option value="__new" ${pick === '__new' ? 'selected' : ''}>＋ A new account…</option></select></label>
      <label class="sh-new"><span>Account name</span><input name="acctName" placeholder="e.g. Hargreaves Lansdown, or Share certificates"></label>
      <label><span>Share or fund name</span><input name="name" required list="shList" placeholder="e.g. Lloyds Banking Group"><datalist id="shList">${L().securities.map((s) => `<option value="${esc(s.name)}">${esc(s.ticker || '')}</option>`).join('')}</datalist></label>
      <label><span>Share code <small>(optional, for prices: e.g. SMWH for London)</small></span><input name="ticker" placeholder="e.g. SMWH" autocapitalize="characters"></label>
      <label><span>Number of shares</span><input name="units" inputmode="decimal" required></label>
      <div class="seg small sh-way" role="radiogroup" aria-label="What you paid"><button type="button" role="radio" aria-checked="true" class="on" data-way="each">Price per share</button><button type="button" role="radio" aria-checked="false" data-way="total">Total paid</button></div>
      <label class="sh-each"><span>Price paid per share (£)</span><input name="price" inputmode="decimal" placeholder="e.g. 0.52 for 52p"></label>
      <label class="sh-total"><span>Total paid, including costs (£)</span><input name="total" inputmode="decimal"></label>
      <label><span>Date bought</span><input type="date" name="date" required value="${last.date || ''}" max="${todayISO()}"></label>
      <label class="sh-each"><span>Dealing costs (£) <small>(optional)</small></span><input name="fees" inputmode="decimal"></label>
      <label><span>Price today per share (£) <small>(optional)</small></span><input name="now" inputmode="decimal" placeholder="Leave blank to look it up later"></label>
      <p class="hint sh-total-line"></p>
      <div class="buttons"><button type="submit" name="again" value="1">Save and add another</button><button class="primary" type="submit">Save</button></div></form>`);
    const form = $('form', wrap);
    let way = 'each', again = false;
    const sync = () => {
      const show = (el, on) => { el.style.display = on ? '' : 'none'; };
      show($('.sh-new', form), form.account.value === '__new');
      form.querySelectorAll('.sh-each').forEach((x) => show(x, way === 'each'));
      show($('.sh-total', form), way === 'total');
      const u = parseFloat(String(form.units.value).replace(/,/g, '')) || 0, p = parseFloat(form.price.value) || 0, f = parseMoney(form.fees.value) || 0;
      $('.sh-total-line', form).textContent = way === 'each' && u && p ? `Cost: £${((Math.round(u * p * 100) + f) / 100).toLocaleString('en-GB', { minimumFractionDigits: 2 })}` : '';
    };
    form.account.addEventListener('change', sync);
    ['units', 'price', 'fees'].forEach((n) => form[n].addEventListener('input', sync));
    form.querySelectorAll('[data-way]').forEach((b) => b.addEventListener('click', () => {
      way = b.dataset.way; form.querySelectorAll('[data-way]').forEach((x) => { x.classList.toggle('on', x === b); x.setAttribute('aria-checked', x === b); }); sync();
    }));
    // a share you've added before fills in its ticker
    form.name.addEventListener('change', () => { const s = L().securities.find((x) => x.name.toLowerCase() === form.name.value.trim().toLowerCase()); if (s && !form.ticker.value) form.ticker.value = s.ticker || ''; });
    form.querySelector('[name=again]').addEventListener('click', () => { again = true; });
    sync();
    form.addEventListener('submit', (e) => {
      e.preventDefault();
      const units = parseFloat(String(form.units.value).replace(/,/g, ''));
      if (!(units > 0)) { alert('Enter the number of shares.'); again = false; return; }
      let cost, price;
      if (way === 'each') {
        price = parseFloat(form.price.value); if (!(price > 0)) { alert('Enter the price you paid per share.'); again = false; return; }
        cost = Math.round(units * price * 100) + (parseMoney(form.fees.value) || 0);
      } else {
        cost = parseMoney(form.total.value); if (!(cost > 0)) { alert('Enter the total you paid.'); again = false; return; }
        price = cost / 100 / units;
      }
      const ops = [];
      let account = form.account.value;
      if (account === '__new') {
        const name = form.acctName.value.trim() || 'Shares';
        account = uid('a');
        ops.push({ type: 'upsertAccount', account: { id: account, name, type: 'investment', opening: 0, closed: false, openDate: form.date.value } });
      }
      const name = form.name.value.trim(), ticker = form.ticker.value.trim().toUpperCase();
      let sec = L().securities.find((s) => (ticker && s.ticker === ticker) || s.name.toLowerCase() === name.toLowerCase());
      if (!sec) { sec = { id: uid('s'), name, ticker, isin: '', kind: 'share', pence: null }; ops.push({ type: 'upsertSecurity', security: sec }); }
      else if (ticker && !sec.ticker) ops.push({ type: 'upsertSecurity', security: { ...sec, ticker } });
      ops.push({ type: 'upsertTxn', txn: { id: uid('t'), account, date: form.date.value, amount: 0, payee: sec.name, memo: 'Shares added', category: null, to: null, cleared: true, inv: { action: 'sharesIn', security: sec.id, units, price: Math.round(price * 10000) / 10000, cost } } });
      const now = parseFloat(form.now.value);
      if (now > 0) ops.push({ type: 'setPrices', prices: [{ security: sec.id, date: todayISO(), price: now }] });
      api.store.apply(...ops);
      api.closeModal();
      api.toast(`${units.toLocaleString('en-GB')} ${sec.name} added`);
      if (again) setTimeout(() => api.addShares(account, { account, date: form.date.value }), 250);
      else location.hash = '#/acct/' + account;
    });
    setTimeout(() => form.name.focus(), 60);
  };
  actions.addShares = (el) => api.addShares(el?.dataset?.id || null);

  // ---------- Your shares: each share by its code, its price and value over time, and the total
  const gbp = (p) => '£' + ((p || 0) / 100).toLocaleString('en-GB', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  const px = (v) => (v == null ? '—' : v < 1 ? `${(v * 100).toFixed(2)}p` : `£${v.toLocaleString('en-GB', { minimumFractionDigits: 2, maximumFractionDigits: 4 })}`);
  // shares of each kind held across all accounts, now
  function held() {
    const l = L(), today = todayISO(), m = new Map();
    for (const a of l.accounts.filter((x) => !x.closed)) for (const h of holdings(l, a.id, today)) {
      if (!(h.units > 1e-9)) continue;
      const x = m.get(h.security) || { sec: h.sec, units: 0, cost: 0, value: 0, income: 0, accounts: [] };
      x.units += h.units; x.cost += h.cost; x.value += h.value; x.income += h.income || 0; x.accounts.push(a.name); m.set(h.security, x);
    }
    return [...m.values()].sort((a, b) => b.value - a.value);
  }
  api.sharesHeld = held;
  // units of a share held on each date, from its transactions
  function unitsOn(secId) {
    const ev = L().transactions.filter((t) => t.inv?.security === secId && t.inv.units).map((t) => ({ d: t.date, u: (['sell', 'sharesOut'].includes(t.inv.action) ? -1 : 1) * t.inv.units })).sort((a, b) => a.d.localeCompare(b.d));
    return (date) => ev.reduce((n, e) => (e.d <= date ? n + e.u : n), 0);
  }
  // the period shown on price and value charts, chosen once for all of them
  const PERIODS = [[7, 'Week'], [31, 'Month'], [365, 'Year'], [1827, '5 years'], [0, 'All']];
  api.chartDays = () => { const v = sessionStorage.getItem('shDays'); const d = v == null ? 365 : +v; return PERIODS.some(([x]) => x === d) ? d : 365; };
  api.periodSeg = () => `<div class="seg small sh-mode sh-period" role="radiogroup" aria-label="Period">${PERIODS.map(([d, t]) => `<button role="radio" aria-checked="${api.chartDays() === d}" class="${api.chartDays() === d ? 'on' : ''}" data-act="shDays" data-v="${d}">${t}</button>`).join('')}</div>`;
  // dates on the axis: day and month for a short period, month and year for a long one
  api.axisDate = (d, days) => (days && days <= 366 ? fmtDate(d).replace(/ \d{4}$/, '') : new Date(d).toLocaleDateString('en-GB', { month: 'short', year: '2-digit' }));
  // at most about 300 points: the last date of each step, so a long chart stays quick and readable
  // spread evenly through time, so years of weekly prices and recent daily ones get their fair share; the latest is always kept
  api.thin = (xs, n = 300, dateOf = (x) => x) => {
    if (xs.length <= n) return xs;
    const t0 = Date.parse(dateOf(xs[0])), span = Date.parse(dateOf(xs[xs.length - 1])) - t0 || 1, out = [];
    let last = -1;
    for (const x of xs) { const b = Math.floor(((Date.parse(dateOf(x)) - t0) / span) * (n - 1)); if (b !== last) { out.push(x); last = b; } else out[out.length - 1] = x; }
    return out;
  };
  // the dates to chart: those in the period, plus the last one before it so the line starts at the period's start
  const datesIn = (ids, from) => {
    const all = [...new Set(L().prices.filter((p) => ids.has(p.security)).map((p) => p.date))].sort();
    if (!from) return all;
    const inside = all.filter((d) => d >= from), before = all.filter((d) => d < from).pop();
    return before ? [before, ...inside] : inside;
  };
  function series(secs, days) {
    const l = L(), from = days ? new Date(Date.now() - days * 86400000).toISOString().slice(0, 10) : '';
    const ids = new Set(secs.map((x) => x.sec.id));
    const dates = api.thin(datesIn(ids, from));
    return { dates, lines: secs.map((x) => { const u = unitsOn(x.sec.id); return { x, values: dates.map((d) => { const p = priceOn(l, x.sec.id, d); return p ? Math.round(u(d) * p.price * 100) : null; }) }; }) };
  }
  const COLORS = ['#13a37a', '#2a6fd0', '#c46a2b', '#8a4fc7', '#b07a12', '#1b8a9a', '#c4457a', '#5b6660'];
  // Investments: one screen, three tabs
  api.investTabs = (on) => `<header><a href="#/more" class="back">‹ More</a><a class="link" href="#/help/investments">Help</a></header><h1 class="pad">Investments</h1>
    <nav class="seg rt-tabs" aria-label="Investments">${[['hold', 'Holdings', '#/shares'], ['time', 'Over time', '#/shares/time'], ['price', 'Prices', '#/securities']]
      .map(([k, t, h]) => `<a href="${h}" class="${on === k ? 'on' : ''}"${on === k ? ' aria-current="page"' : ''}>${t}</a>`).join('')}</nav>`;
  api.views.shares = (arg) => {
    const H = held(), l = L();
    const days = api.chartDays();
    const total = H.reduce((t, x) => t + x.value, 0), cost = H.reduce((t, x) => t + x.cost, 0);
    const last = (id) => { const ps = l.prices.filter((p) => p.security === id).sort((a, b) => b.date.localeCompare(a.date)); return { now: ps[0], prev: ps[1] }; };
    const S = series(H, days);
    const mode = sessionStorage.getItem('shMode') || 'total';
    const chart = arg !== 'time' ? '' : S.dates.length > 1 ? api.chart((h) => multiLine(h, S.dates.map((d) => api.axisDate(d, days)),
      mode === 'total' ? [{ name: 'Total', color: 'var(--series-line)', values: S.dates.map((_, i) => S.lines.reduce((t, s) => t + (s.values[i] || 0), 0)) }]
        : S.lines.map((s, k) => ({ name: s.x.sec.ticker || s.x.sec.name, color: COLORS[k % COLORS.length], values: s.values })), { tips: S.dates.map((d) => fmtDate(d)), totalTip: mode !== 'total' })) : '<p class="small">No prices in this period yet.</p>';
    const key = !!l.settings?.avKey;
    const income = H.reduce((t, x) => t + x.income, 0);
    const gain = total - cost + income;
    const code = (x) => esc((x.sec.ticker || '').replace(/\.(LON|LSE|L)$/i, '') || x.sec.name);
    const summary = `<section class="card"><div class="stat-row"><div><span>Value</span><b>${gbp(total)}</b></div><div><span>Paid</span><b>${gbp(cost)}</b></div><div><span>Gain</span><b class="${gain < 0 ? 'neg' : 'pos'}">${gbp(gain)}</b></div></div>
      ${income ? `<p class="small sh-inc">Gain includes ${gbp(income)} of dividends and interest received${cost ? `: ${((gain / cost) * 100).toFixed(1)}% on what you paid` : ''}.</p>` : ''}</section>`;
    const buttons = `<div class="buttons pad">${key ? '<button data-act="pricesFetch">Update prices now</button>' : '<a class="btn" href="#/settings">Add a price key in Settings</a>'}<button data-act="addShares">Add shares you hold</button></div>`;
    if (!H.length) return `${api.investTabs('hold')}${api.emptyState('No shares or funds yet. Add the shares you hold, with their codes, and their prices are tracked here.', 'Add shares you hold', 'data-act="addShares"')}${buttons}<nav class="ip-nav"><a class="card link-card" href="#/trades"><span><b>Import from your platform</b><small>Trades, dividends and cash from the CSV history you download from your platform</small></span><span class="chev">›</span></a></nav>`;
    if (arg === 'time') return `${api.investTabs('time')}${summary}
      <section class="card">
        <div class="seg small sh-mode" role="radiogroup" aria-label="Show"><button role="radio" aria-checked="${mode === 'total'}" class="${mode === 'total' ? 'on' : ''}" data-act="shMode" data-v="total">Total value</button><button role="radio" aria-checked="${mode !== 'total'}" class="${mode !== 'total' ? 'on' : ''}" data-act="shMode" data-v="each">Each share</button></div>
        ${mode !== 'total' ? `<div class="legend">${S.lines.map((s, k) => `<span><i style="background:${COLORS[k % COLORS.length]}"></i>${esc(s.x.sec.ticker || s.x.sec.name)}</span>`).join('')}</div>` : ''}
        ${chart}
        ${api.periodSeg()}
        ${(() => { const H2 = l.settings?.priceHistory || {}, need = H.filter((x) => x.sec.ticker && !H2[x.sec.id]).length; return key && need ? `<p class="small">Older prices are still to come for ${need} share${need === 1 ? '' : 's'}: a few are added each day. <button class="link" data-act="histFetch">Get them now</button></p>` : ''; })()}</section>
      <nav class="ip-nav">
        <a class="card link-card" href="#/funds/bench"><span><b>Against an index</b><small>Your return each year beside the FTSE All-Share, All-World, 60/40 or cash</small></span><span class="chev">›</span></a>
        <a class="card link-card" href="#/reports/invest"><span><b>Performance, allocation and dividends</b><small>Return each year, where your money is, the dividend calendar and capital gains</small></span><span class="chev">›</span></a>
      </nav>`;
    return `${api.investTabs('hold')}${summary}
      <h2 class="pad sh-h">By share or fund, wherever it's held</h2>
      <section class="card"><table class="tbl hold"><thead><tr><th>Share</th><th>Value</th><th>Gain</th></tr></thead><tbody>
        ${H.map((x) => { const L2 = last(x.sec.id), ch = L2.now && L2.prev ? (L2.now.price - L2.prev.price) / L2.prev.price : null; const g = x.value - x.cost + x.income;
          return `<tr data-act="goSec" data-id="${x.sec.id}"><td><b>${code(x)}</b><small>${x.sec.ticker ? esc(x.sec.name) + ' · ' : ''}${esc([...new Set(x.accounts)].join(', '))}<br>${x.units.toLocaleString('en-GB')} at ${px(L2.now?.price ?? null)}${ch != null ? ` <span class="${ch < 0 ? 'neg' : 'pos'}">${ch >= 0 ? '+' : ''}${(ch * 100).toFixed(1)}%</span>` : ''}${L2.now ? ` · ${fmtDate(L2.now.date)}` : ' · no price yet'}</small></td>
            <td>${gbp(x.value)}</td><td class="${g < 0 ? 'neg' : 'pos'}">${gbp(g)}<small>${x.cost ? `${((g / x.cost) * 100).toFixed(1)}%` : ''}</small></td></tr>`; }).join('')}</tbody></table>
        ${income ? '<p class="foot">Gain includes dividends and interest received.</p>' : ''}</section>
      ${buttons}
      <nav class="ip-nav"><a class="card link-card" href="#/trades"><span><b>Import from your platform</b><small>Trades, dividends and cash from the CSV history you download from AJ Bell, HL, Vanguard and others</small></span><span class="chev">›</span></a>
      <a class="card link-card" href="#/charges"><span><b>What your charges cost</b><small>Fund and platform charges in pounds, this year and over your plan</small></span><span class="chev">›</span></a>
      <a class="card link-card" href="#/spread"><span><b>How spread out you are</b><small>Cash over the protection limit, one company, one share, one part of the world</small></span><span class="chev">›</span></a>
      <a class="card link-card" href="#/funds"><span><b>Inside your funds</b><small>The companies, regions and industries you own through your funds, and what's held more than one way</small></span><span class="chev">›</span></a></nav>
      <p class="foot pad">${key ? `Prices update once a day when you open the app${l.settings?.pricesFetched ? `; last ${fmtDate(l.settings.pricesFetched)}` : ''}. Only each share's code is sent to Alpha Vantage, never what you hold.` : 'To get prices automatically, add a free Alpha Vantage key in Settings › More settings › Share and fund prices.'}</p>`;
  };
  actions.shMode = (el) => { sessionStorage.setItem('shMode', el.dataset.v); api.render(); };
  actions.shDays = (el) => { sessionStorage.setItem('shDays', el.dataset.v); api.render(); };
  // on a share's own page: its value over time, as well as its price
  api.shareValueChart = (secId) => {
    const x = held().find((h) => h.sec.id === secId); if (!x) return '';
    const days = api.chartDays(), S = series([x], days); if (S.dates.length < 2) return '';
    return `<div class="legend"><span><i style="background:#2a6fd0"></i>Value of your ${x.units.toLocaleString('en-GB')} shares</span></div>${api.chart((h) => multiLine(h, S.dates.map((d) => api.axisDate(d, days)), [{ name: 'Value', color: '#2a6fd0', values: S.lines[0].values }], { tips: S.dates.map((d) => fmtDate(d)) }))}`;
  };
}
