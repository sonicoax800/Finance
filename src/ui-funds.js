// Inside your funds (#/funds): look-through to the companies, regions and industries, and your return against an index.
// Only a fund's code is ever sent (to Alpha Vantage, with your own key), never what you hold.
import { todayISO } from './ledger.js';
import { lookThrough, parseHoldings, yearlyReturns, BENCHMARKS, benchReturn, BENCH_PROXY, REGIONS } from './funds.js';
import { readHoldings } from './holdingsfile.js';
import { parseCSV } from './bankimport.js';
import { readWorkbook } from './excel.js';
import { holdings } from './invest.js';

const DAY = 86400000;
export const lookAge = (look, today) => (look?.date ? Math.round((Date.parse(today) - Date.parse(look.date)) / DAY) : null);
// a fund's contents from Alpha Vantage's ETF profile; only the code is sent
export async function etfProfile(ticker, key) {
  const sym = String(ticker).replace(/\.(LON|LSE|L)$/i, '');
  const r = await fetch(`https://www.alphavantage.co/query?function=ETF_PROFILE&symbol=${encodeURIComponent(sym)}&apikey=${encodeURIComponent(key)}`);
  const j = await r.json();
  if (!j.holdings?.length) return { ok: false, limit: !!(j.Information || j.Note), sym };
  const hold = j.holdings.slice(0, 200).map((h) => ({ name: h.description || h.symbol, pct: +(+h.weight * 100).toFixed(3) })).filter((h) => h.pct > 0);
  const sectors = Object.fromEntries((j.sectors || []).map((x) => [x.sector.toLowerCase().replace(/^\w/, (c) => c.toUpperCase()), +(+x.weight * 100).toFixed(1)]));
  return { ok: true, sym, look: { holdings: hold, sectors, date: new Date().toISOString().slice(0, 10), source: 'fetched' } };
}

export function installFunds(api) {
  const { esc, views, actions } = api;
  const L = () => api.store.ledger;
  const gbp = (p) => '£' + Math.round((p || 0) / 100).toLocaleString('en-GB');
  const pc = (v, d = 1) => `${v.toFixed(d)}%`;
  const sgn = (r) => (r == null ? '—' : `${r < 0 ? '−' : ''}${Math.abs(r * 100).toFixed(1)}%`);
  const bar = (p, max, color = 'var(--series-line)') => `<div class="fd-bar" aria-hidden="true"><i style="width:${Math.max(1, Math.min(100, (p / Math.max(max, 0.01)) * 100)).toFixed(1)}%;background:${color}"></i></div>`;
  const tabs = (on) => `<header><a href="#/shares" class="back">‹ Investments</a><a class="link" href="#/help/investments">Help</a></header><h1 class="pad">Inside your funds</h1>
    <nav class="seg rt-tabs" aria-label="Inside your funds">${[['look', 'Look-through', '#/funds'], ['bench', 'Against an index', '#/funds/bench']].map(([k, t, h]) => `<a href="${h}" class="${on === k ? 'on' : ''}"${on === k ? ' aria-current="page"' : ''}>${t}</a>`).join('')}</nav>`;

  const heldSecs = () => { const l = L(), set = new Set(); for (const a of l.accounts) if (!a.closed) for (const h of holdings(l, a.id)) if (h.units > 1e-9) set.add(h.security); return set; };
  const staleFunds = () => { const l = L(), held = heldSecs(), today = todayISO(); return l.securities.filter((x) => held.has(x.id) && x.look?.date && lookAge(x.look, today) > 92); };
  api.notices.push(() => { const st = staleFunds(); return st.length ? `<a class="notice" href="#/funds"><b>What ${st.length === 1 ? esc(st[0].name) : st.length + ' funds'} hold${st.length === 1 ? 's' : ''} is over 3 months old</b><span>Update</span></a>` : ''; });
  // once a month per fund: refresh contents fetched by code, and try ETFs not yet filled in; two a day at most
  api.bootHooks.push(async () => {
    const l = L(), key = l.settings?.avKey, today = todayISO();
    if (!key || l.settings?.autoPrices === false) return;
    const auto = l.settings?.lookAuto || {};
    if (auto.day === today) return;
    const held = heldSecs(), tried = auto.tried || {};
    const due = l.securities.filter((x) => held.has(x.id) && x.ticker && !['share', 'trust'].includes(x.kind)
      && ((x.look?.source === 'fetched' && lookAge(x.look, today) > 30) || (!x.look && !(tried[x.id] && (Date.parse(today) - Date.parse(tried[x.id])) / DAY < 30)))).slice(0, 2);
    if (!due.length) return;
    await new Promise((r) => setTimeout(r, 15000));
    const ops = [], nt = { ...tried };
    for (const x of due) {
      try { const r = await etfProfile(x.ticker, key); nt[x.id] = today; if (r.limit) break; if (r.ok) ops.push({ type: 'upsertSecurity', security: { ...L().securities.find((y) => y.id === x.id), look: { ...(x.look || {}), ...r.look, regions: x.look?.regions } } }); } catch { break; }
    }
    api.store.apply(...ops, { type: 'setSettings', settings: { lookAuto: { day: today, tried: nt } } });
  });
  views.funds = (arg) => (arg === 'bench' ? benchView() : lookView());

  const lookView = () => {
    const l = L(), X = lookThrough(l, todayISO());
    if (!X.total) return `${tabs('look')}<section class="card"><p class="small">No shares or funds held yet.</p></section>`;
    const top = X.companies.slice(0, 12), max = top[0]?.pct || 1;
    const multi = X.multi[0];
    const regMax = Math.max(...X.regions.map((r) => r.pct), 1), secMax = Math.max(...X.sectors.map((r) => r.pct), 1);
    return `${tabs('look')}
      <p class="pad small">Your ${gbp(X.total)} of shares and funds, opened up into what they hold: ISAs, pensions with funds, and share accounts together.</p>
      <h2 class="pad al-h">Biggest companies you own</h2>
      <section class="card"><ul class="fd-list">${top.map((c) => `<li><div class="cp-row"><b>${esc(c.name)}</b><span>${gbp(c.value)} · ${pc(c.pct)}</span></div>${bar(c.pct, max)}<small>${esc(c.via.join(', '))}</small></li>`).join('')}</ul>
        ${X.companies.length ? '' : '<p class="small">Add what your funds hold to see the companies inside them.</p>'}</section>
      ${multi ? `<p class="pad fd-note"><b>${esc(multi.name)} is held ${multi.via.length} ways</b>: ${esc(multi.via.join(', '))}, ${gbp(multi.value)} in all, ${pc(multi.pct)} of your investments.</p>` : ''}
      <h2 class="pad al-h">Where in the world</h2>
      <section class="card"><ul class="fd-list">${X.regions.map((r) => `<li><div class="cp-row"><span>${esc(r.name)}</span><span>${pc(r.pct, 0)}</span></div>${bar(r.pct, regMax, r.name === 'Not known' ? '#c9cfc9' : 'var(--series-line)')}</li>`).join('')}</ul></section>
      <h2 class="pad al-h">By industry</h2>
      <section class="card"><ul class="fd-list">${X.sectors.map((r) => `<li><div class="cp-row"><span>${esc(r.name)}</span><span>${pc(r.pct, 0)}</span></div>${bar(r.pct, secMax, r.name === 'Not known' ? '#c9cfc9' : 'var(--series-in)')}</li>`).join('')}</ul></section>
      ${X.unknownFunds.length ? `<h2 class="pad al-h">Funds to fill in</h2><section class="card"><p class="small">${gbp(X.unknown)} is in funds whose contents aren't known yet. Choose each fund company's holdings file, fetch by code, or copy from the factsheet.</p>
        <ul class="list">${X.unknownFunds.map((f) => `<li><button class="row mrow cs-row" data-act="fundLook" data-id="${f.sec.id}"><span class="ml"><b>${esc(f.sec.name)}</b><small class="msub">${esc(f.sec.ticker || f.sec.isin || '')}</small></span><span class="mx"><b>${gbp(f.value)}</b><small class="msub">Fill in ›</small></span></button></li>`).join('')}</ul></section>` : ''}
      ${(() => { const st = staleFunds(); return st.length ? `<h2 class="pad al-h">Due an update</h2><section class="card"><p class="small">Contents over three months old. Choose each fund company's latest holdings file, or fetch again.</p><ul class="list">${st.map((x) => `<li><button class="row mrow cs-row" data-act="fundLook" data-id="${x.id}"><span class="ml"><b>${esc(x.name)}</b><small class="msub">As at ${esc(x.look.date.split('-').reverse().join('/'))}</small></span><span class="mx">Update ›</span></button></li>`).join('')}</ul></section>` : ''; })()}
      <details class="card" data-fold="fdKnown"><summary><b>Funds with contents</b><small class="ip-blk">Change or refresh what each fund holds</small></summary>
        <ul class="list">${l.securities.filter((s) => s.look).map((s) => `<li><button class="row mrow cs-row" data-act="fundLook" data-id="${s.id}"><span class="ml"><b>${esc(s.name)}</b><small class="msub">${s.look.source === 'fetched' ? 'Fetched, refreshed monthly' : s.look.source === 'file' ? 'From the fund company\u2019s file' : 'Typed in'}${s.look.date ? ', as at ' + esc(s.look.date.split('-').reverse().join('/')) : ''}</small></span><span class="mx">${(lookAge(s.look, todayISO()) ?? 0) > 92 ? '<i class="chip warn">Over 3 months old</i>' : '›'}</span></button></li>`).join('') || '<li class="small">None yet.</li>'}</ul></details>
      <p class="foot pad">Shares you hold directly count as themselves. A fund's top holdings usually cover part of it; the rest is spread too thinly to list.</p>`;
  };

  actions.fundLook = (el) => {
    const l = L(), s = l.securities.find((x) => x.id === el.dataset.id);
    if (!s) return;
    const lk = s.look || {};
    const key = !!l.settings?.avKey;
    const w = api.modal(esc(s.name), `<form class="form">
      ${lk.date ? `<p class="small">Now: ${lk.source === 'file' ? `from ${esc(lk.file || 'the fund company\u2019s file')}` : lk.source === 'fetched' ? 'fetched' : 'typed in'}, as at ${esc(lk.date.split('-').reverse().join('/'))}${lk.count ? ` · ${lk.count.toLocaleString('en-GB')} holdings` : ''}.</p>` : ''}
      <label class="btn primary wide-btn">Choose the fund company's holdings file<input type="file" accept=".csv,.xlsx,.xls,text/csv,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" data-file hidden></label>
      <p class="hint">On the fund's page at iShares, Vanguard, L&amp;G, HSBC and others, look for Holdings and download the full list (CSV or Excel). It's read on this device.</p>
      ${key && s.ticker ? `<p><button type="button" data-fetch>Fetch contents for ${esc(s.ticker)}</button></p><p class="hint">Works for many ETFs, and is then refreshed each month. Only the code is sent.</p>` : ''}
      <label><span>Top holdings, one a line: name and %</span><textarea name="holdings" rows="7" placeholder="Apple 4.2%\nMicrosoft 3.9%\nUnilever 1.1%">${esc((lk.holdings || []).map((h) => `${h.name} ${h.pct}%`).join('\n'))}</textarea></label>
      <fieldset class="basis"><legend>Where in the world, %</legend><div class="wf-grid">${REGIONS.map((r) => `<label><span>${r}</span><input inputmode="decimal" name="r_${r}" value="${lk.regions?.[r] ?? ''}"></label>`).join('')}</div></fieldset>
      <label><span>Industries, one a line: name and %</span><textarea name="sectors" rows="5" placeholder="Technology 24%\nFinancials 15%">${esc(Object.entries(lk.sectors || {}).map(([k, v]) => `${k} ${v}%`).join('\n'))}</textarea></label>
      <p class="hint">From the fund's factsheet on its provider's site. Percentages of the whole fund.</p>
      <div class="buttons">${s.look ? '<button type="button" class="danger" data-clear>Clear</button>' : ''}<button class="primary">Save</button></div></form>`);
    const form = w.querySelector('form');
    const put = (look) => { api.store.apply({ type: 'upsertSecurity', security: { ...s, look } }); api.closeModal(); };
    w.querySelector('[data-clear]')?.addEventListener('click', () => put(undefined));
    w.querySelector('[data-fetch]')?.addEventListener('click', async (e) => {
      e.target.disabled = true; e.target.textContent = 'Fetching…';
      try {
        const r = await etfProfile(s.ticker, l.settings.avKey);
        if (!r.ok) { api.toast(r.limit ? 'Price service limit reached: try again tomorrow' : `No contents found for ${r.sym}: choose the fund company's file, or type from the factsheet`); e.target.disabled = false; e.target.textContent = 'Fetch again'; return; }
        put({ ...lk, ...r.look, regions: lk.regions });
        api.toast('Contents fetched');
      } catch { api.toast("Couldn't reach the price service"); e.target.disabled = false; }
    });
    w.querySelector('[data-file]')?.addEventListener('change', async (e) => {
      const f = e.target.files?.[0]; if (!f) return;
      try {
        let res = null;
        if (/\.xlsx?$/i.test(f.name) || /sheet|excel/.test(f.type)) {
          const sheets = await readWorkbook(await api.loadExcelJS(), await f.arrayBuffer());
          for (const sh of sheets) { const r = readHoldings(sh.rows); if (r.ok && (!res || r.count > res.count)) res = r; }
        } else res = readHoldings(parseCSV(await api.decodeFile(f)));
        if (!res?.ok) { api.toast('No holdings and weights found in that file'); return; }
        put({ ...res.look, date: res.look.date || todayISO(), file: f.name.slice(0, 80) });
        api.toast(`${res.count.toLocaleString('en-GB')} holdings read${res.look.date ? `, as at ${res.look.date.split('-').reverse().join('/')}` : ''}`);
      } catch { api.toast("That file couldn't be read"); }
    });
    form.addEventListener('submit', (e) => {
      e.preventDefault();
      const regions = Object.fromEntries(REGIONS.map((r) => [r, parseFloat(form['r_' + r].value)]).filter(([, v]) => v > 0));
      const sectors = Object.fromEntries(parseHoldings(form.sectors.value).map((x) => [x.name, x.pct]));
      const holdingsT = parseHoldings(form.holdings.value);
      put(holdingsT.length || Object.keys(regions).length || Object.keys(sectors).length ? { holdings: holdingsT, regions, sectors, date: todayISO(), source: 'typed' } : undefined);
    });
  };

  // ---------- against an index
  const benchView = () => {
    const l = L(), today = todayISO();
    const kind = BENCHMARKS[sessionStorage.getItem('fdBench')] ? sessionStorage.getItem('fdBench') : 'allshare';
    const Y = yearlyReturns(l, today).slice(-10);
    const sel = `<label class="ip-field"><span>Compare with</span><select data-on="change" data-act="fdBench" aria-label="Compare with">${Object.entries(BENCHMARKS).map(([k, v]) => `<option value="${k}" ${k === kind ? 'selected' : ''}>${v}</option>`).join('')}</select></label>`;
    if (!Y.length) return `${tabs('bench')}<section class="card">${sel}<p class="small">Not enough history in your ISA and investment accounts to measure a return yet.</p></section>`;
    const rows = Y.map((y) => ({ ...y, idx: benchReturn(kind, y.year, l) }));
    const both = rows.filter((r) => r.idx != null && !r.partial);
    const ann = (xs, k) => (xs.length ? Math.pow(xs.reduce((t, r) => t * (1 + r[k]), 1), 1 / xs.length) - 1 : null);
    const you = ann(both, 'ret'), idx = ann(both, 'idx');
    // growth of £100 over the years both are known
    let a = 100, b = 100; const pts = [[a, b]]; for (const r of both) { a *= 1 + r.ret; b *= 1 + r.idx; pts.push([a, b]); }
    const W = 326, H = 160, l0 = 34, max = Math.max(...pts.flat()), min = Math.min(...pts.flat(), 100);
    const X = (i) => l0 + (W - l0 - 6) * (pts.length > 1 ? i / (pts.length - 1) : 0), Yp = (v) => 10 + (H - 30) * (1 - (v - min) / Math.max(1, max - min));
    const line = (k) => pts.map((p, i) => `${i ? 'L' : 'M'}${X(i).toFixed(1)} ${Yp(p[k]).toFixed(1)}`).join(' ');
    const chart = both.length ? `<svg class="fl-bars" viewBox="0 0 ${W} ${H}" role="img" aria-label="Growth of £100: yours to £${Math.round(a)}, ${esc(BENCHMARKS[kind])} to £${Math.round(b)}">
      <line x1="${l0}" x2="${W}" y1="${Yp(100)}" y2="${Yp(100)}" stroke="var(--line-2)"/><text x="${l0 - 4}" y="${Yp(100) + 3}" text-anchor="end" font-size="10" fill="var(--muted)">£100</text>
      <path d="${line(1)}" fill="none" stroke="#8a8f8b" stroke-width="2" stroke-dasharray="5 4"/><path d="${line(0)}" fill="none" stroke="var(--series-line)" stroke-width="2.5"/>
      <text x="${W - 4}" y="${Yp(b) - 5}" text-anchor="end" font-size="11" fill="var(--muted)">Index £${Math.round(b)}</text><text x="${W - 4}" y="${Yp(a) + 14}" text-anchor="end" font-size="11" font-weight="600" fill="currentColor">You £${Math.round(a)}</text>
      <text x="${l0}" y="${H - 4}" font-size="10" fill="var(--muted)">${both[0].year - 1}</text><text x="${W - 4}" y="${H - 4}" text-anchor="end" font-size="10" fill="var(--muted)">${both[both.length - 1].year}</text></svg>` : '';
    const needFetch = (kind === 'world' || rows.some((r) => r.partial)) && !l.settings?.bench?.[kind === 'world' ? 'world' : 'allshare'];
    return `${tabs('bench')}
      <section class="card al-first">${sel}
        ${you != null ? `<div class="stat-row"><div><span>You, ${both.length} yr${both.length === 1 ? '' : 's'}</span><b>${sgn(you)} a yr</b></div><div><span>Index</span><b>${sgn(idx)} a yr</b></div><div><span>Difference</span><b class="${you - idx < 0 ? 'neg' : 'pos'}">${you - idx >= 0 ? '+' : '−'}${Math.abs((you - idx) * 100).toFixed(1)}%</b></div></div>${chart}`
          : `<p class="small">No full years where both are known yet.</p>`}
        ${needFetch ? `<p class="small">${kind === 'world' ? 'All-World' : 'This year\'s index'} figures come from a tracker fund's prices. ${l.settings?.avKey ? '<button data-act="fdFetch">Fetch them</button>' : 'Add a price key in Settings › More settings to fetch them.'}</p>` : ''}
      </section>
      <section class="card"><h2>Each year</h2><div class="tbl-wrap"><table class="tbl"><thead><tr><th>Year</th><th>You</th><th>Index</th><th>Difference</th></tr></thead><tbody>
        ${rows.map((r) => `<tr><td>${r.year}${r.partial ? '<small>so far</small>' : ''}</td><td>${sgn(r.ret)}</td><td>${sgn(r.idx)}</td><td class="${r.idx == null ? '' : r.ret - r.idx < 0 ? 'neg' : 'pos'}">${r.idx == null ? '—' : `${r.ret - r.idx >= 0 ? '+' : '−'}${Math.abs((r.ret - r.idx) * 100).toFixed(1)}%`}</td></tr>`).join('')}
      </tbody></table></div></section>
      <p class="foot pad">Your return is for your ISA and investment accounts together, allowing for money paid in and taken out on the dates they happened, so it's fair to compare. Index figures are total returns with dividends: UK figures to ${2025} from the history the odds use; later years and All-World from a tracker fund's prices. Past returns don't promise future ones.</p>`;
  };
  actions.fdBench = (el) => { sessionStorage.setItem('fdBench', el.value); api.render(); };
  actions.fdFetch = async (el) => {
    const l = L(), kind = sessionStorage.getItem('fdBench') === 'world' ? 'world' : 'allshare';
    el.disabled = true; el.textContent = 'Fetching…';
    try {
      const r = await fetch(`https://www.alphavantage.co/query?function=TIME_SERIES_MONTHLY_ADJUSTED&symbol=${BENCH_PROXY[kind]}&apikey=${encodeURIComponent(l.settings.avKey)}`);
      const j = await r.json();
      const ser = j['Monthly Adjusted Time Series'];
      if (!ser) { api.toast(j.Information || j.Note ? 'Price service limit reached: try again tomorrow' : 'No prices found'); el.disabled = false; el.textContent = 'Fetch again'; return; }
      const months = Object.fromEntries(Object.entries(ser).map(([d, v]) => [d.slice(0, 7), +v['5. adjusted close']]));
      api.store.apply({ type: 'setSettings', settings: { bench: { ...(l.settings.bench || {}), [kind]: { months, fetched: todayISO(), symbol: BENCH_PROXY[kind] } } } });
      api.toast('Index figures fetched');
    } catch { api.toast("Couldn't reach the price service"); el.disabled = false; }
  };
}
