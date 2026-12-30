// Inside your funds (#/funds): look-through to the companies, regions and industries, and your return against an index.
// Only a fund's code is ever sent (to Alpha Vantage, with your own key), never what you hold.
import { todayISO } from './ledger.js';
import { lookThrough, parseHoldings, yearlyReturns, BENCHMARKS, benchReturn, BENCH_PROXY, REGIONS } from './funds.js';

export function installFunds(api) {
  const { esc, views, actions } = api;
  const L = () => api.store.ledger;
  const gbp = (p) => '£' + Math.round((p || 0) / 100).toLocaleString('en-GB');
  const pc = (v, d = 1) => `${v.toFixed(d)}%`;
  const sgn = (r) => (r == null ? '—' : `${r < 0 ? '−' : ''}${Math.abs(r * 100).toFixed(1)}%`);
  const bar = (p, max, color = 'var(--series-line)') => `<div class="fd-bar" aria-hidden="true"><i style="width:${Math.max(1, Math.min(100, (p / Math.max(max, 0.01)) * 100)).toFixed(1)}%;background:${color}"></i></div>`;
  const tabs = (on) => `<header><a href="#/shares" class="back">‹ Investments</a><a class="link" href="#/help/investments">Help</a></header><h1 class="pad">Inside your funds</h1>
    <nav class="seg rt-tabs" aria-label="Inside your funds">${[['look', 'Look-through', '#/funds'], ['bench', 'Against an index', '#/funds/bench']].map(([k, t, h]) => `<a href="${h}" class="${on === k ? 'on' : ''}"${on === k ? ' aria-current="page"' : ''}>${t}</a>`).join('')}</nav>`;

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
      ${X.unknownFunds.length ? `<h2 class="pad al-h">Funds to fill in</h2><section class="card"><p class="small">${gbp(X.unknown)} is in funds whose contents aren't known yet. Fetch them by code, or copy the top holdings and regions from each fund's factsheet.</p>
        <ul class="list">${X.unknownFunds.map((f) => `<li><button class="row mrow cs-row" data-act="fundLook" data-id="${f.sec.id}"><span class="ml"><b>${esc(f.sec.name)}</b><small class="msub">${esc(f.sec.ticker || f.sec.isin || '')}</small></span><span class="mx"><b>${gbp(f.value)}</b><small class="msub">Fill in ›</small></span></button></li>`).join('')}</ul></section>` : ''}
      <details class="card" data-fold="fdKnown"><summary><b>Funds with contents</b><small class="ip-blk">Change or refresh what each fund holds</small></summary>
        <ul class="list">${l.securities.filter((s) => s.look).map((s) => `<li><button class="row mrow cs-row" data-act="fundLook" data-id="${s.id}"><span class="ml"><b>${esc(s.name)}</b><small class="msub">${s.look.source === 'fetched' ? 'Fetched' : 'Typed in'}${s.look.date ? ' ' + esc(s.look.date) : ''}</small></span><span class="mx">›</span></button></li>`).join('') || '<li class="small">None yet.</li>'}</ul></details>
      <p class="foot pad">Shares you hold directly count as themselves. A fund's top holdings usually cover part of it; the rest is spread too thinly to list.</p>`;
  };

  actions.fundLook = (el) => {
    const l = L(), s = l.securities.find((x) => x.id === el.dataset.id);
    if (!s) return;
    const lk = s.look || {};
    const key = !!l.settings?.avKey;
    const w = api.modal(esc(s.name), `<form class="form">
      ${key && s.ticker ? `<p><button type="button" data-fetch>Fetch contents for ${esc(s.ticker)}</button></p><p class="hint">Works for many ETFs. Only the code is sent.</p>` : ''}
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
        const sym = String(s.ticker).replace(/\.(LON|LSE|L)$/i, '');
        const r = await fetch(`https://www.alphavantage.co/query?function=ETF_PROFILE&symbol=${encodeURIComponent(sym)}&apikey=${encodeURIComponent(l.settings.avKey)}`);
        const j = await r.json();
        if (!j.holdings?.length) { api.toast(j.Information || j.Note ? 'Price service limit reached: try again tomorrow' : `No contents found for ${sym}: type them from the factsheet`); e.target.disabled = false; e.target.textContent = 'Fetch again'; return; }
        const holdingsF = j.holdings.slice(0, 25).map((h) => ({ name: h.description || h.symbol, pct: +(+h.weight * 100).toFixed(2) })).filter((h) => h.pct > 0);
        const sectors = Object.fromEntries((j.sectors || []).map((x) => [x.sector.replace(/\b\w/g, (c) => c.toUpperCase()).toLowerCase().replace(/^\w/, (c) => c.toUpperCase()), +(+x.weight * 100).toFixed(1)]));
        put({ ...lk, holdings: holdingsF, sectors, date: todayISO(), source: 'fetched' });
        api.toast('Contents fetched');
      } catch { api.toast("Couldn't reach the price service"); e.target.disabled = false; }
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
