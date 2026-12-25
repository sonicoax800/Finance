// Investments tab: performance against a benchmark, asset allocation with targets, dividend calendar.
import { fmt, fmtDate, todayISO, accountById } from './ledger.js';
import { performance, benchmarkReturn, allocation, drift, dividendCalendar, investAccounts, ASSET_CLASSES } from './portfolio.js';

export function installPortfolio(api) {
  const { esc, $, actions } = api;
  const L = () => api.L;
  const whole = (p) => fmt(Math.round((p || 0) / 100) * 100).replace(/\.00$/, '');
  const pct = (r, plus = true) => (r == null || !isFinite(r) ? '—' : `${plus && r > 0 ? '+' : r < 0 ? '−' : ''}${Math.abs(r * 100).toFixed(1)}%`);
  const inv = () => L().settings?.invest || {};
  const setInv = (patch) => api.store.apply({ type: 'setSettings', settings: { invest: { ...inv(), ...patch } } });
  const monthName = (k) => new Date(Date.UTC(+k.slice(0, 4), +k.slice(5, 7) - 1, 1)).toLocaleDateString('en-GB', { month: 'short', timeZone: 'UTC' });

  api.portfolioCards = () => {
    const l = L(), today = todayISO(), s = inv();
    const accts = investAccounts(l);
    if (!accts.length) return '';
    const scope = accts.some((a) => a.id === s.scope) ? [s.scope] : accts.map((a) => a.id);
    const bench = l.securities.find((x) => x.id === s.benchmark);
    const rows = [1, 3, 5].map((y) => ({ y, p: performance(l, scope, today, y), b: bench ? benchmarkReturn(l, bench.id, today, y) : null }));
    const r1 = rows[0].p;
    const perf = api.fold('Performance', r1.pct != null ? `Last year ${pct(r1.pct)}${rows[0].b ? `, benchmark ${pct(rows[0].b.pa ?? rows[0].b.pct)}` : ''}` : 'Gain over 1, 3 and 5 years', `
      <div class="wf-grid"><label><span>Accounts</span><select data-on="change" data-act="pfSet" data-f="scope"><option value="">All investments and pots</option>${accts.map((a) => `<option value="${a.id}" ${s.scope === a.id ? 'selected' : ''}>${esc(a.name)}</option>`).join('')}</select></label>
        <label><span>Compare with</span><select data-on="change" data-act="pfSet" data-f="benchmark"><option value="">Nothing</option>${l.securities.map((x) => `<option value="${x.id}" ${s.benchmark === x.id ? 'selected' : ''}>${esc(x.name)}</option>`).join('')}</select></label></div>
      <table class="tbl perf"><thead><tr><th></th><th>Gain</th><th>Return</th><th>A year</th>${bench ? '<th>Benchmark a year</th>' : ''}</tr></thead><tbody>
        ${rows.map(({ y, p, b }) => `<tr><td>${y} year${y > 1 ? 's' : ''}${p.partial ? '<small>part of the time</small>' : ''}</td><td class="${p.gain < 0 ? 'neg' : 'pos'}">${whole(p.gain)}</td><td>${pct(p.pct)}</td><td>${pct(p.pa)}</td>${bench ? `<td>${b ? pct(b.pa ?? b.pct) : '<small>no prices</small>'}</td>` : ''}</tr>`).join('')}</tbody></table>
      <p class="foot">Gain is the change in value less money paid in. Return is that gain on the money at work; "a year" is the yearly rate, allowing for when money went in or out. ${bench ? `The benchmark is ${esc(bench.name)}'s price change, from the prices you've recorded (dividends not included).` : 'Choose an investment to compare with, such as a global tracker fund; it needs prices recorded back over the period.'} Past performance is no guide to the future.</p>`);

    const al = allocation(l, today, undefined, s.potAsset || null);
    const t = s.targets || null;
    const d = drift(al, t);
    const mx = Math.max(1, ...d.map((r) => Math.max(r.actual, r.target || 0)));
    const alloc = al.total ? api.fold('Asset allocation', d.filter((r) => r.value > 0).map((r) => `${r.name} ${Math.round(r.actual * 100)}%`).join(' · '), `<div class="btn-row fold-act"><button class="link" data-act="pfTargets">${t ? 'Change targets' : '＋ Add targets'}</button></div>
      <ul class="alloc">${d.map((r) => `<li><span class="al-name">${r.name}</span><span class="al-val">${whole(r.value)}</span><span class="al-pct">${Math.round(r.actual * 100)}%${r.target != null ? `<small> of ${Math.round(r.target * 100)}%</small>` : ''}</span>
        <span class="al-track"><span class="al-bar al-${r.k}" style="width:${((r.actual / mx) * 100).toFixed(1)}%"></span>${r.target != null ? `<span class="al-target" style="left:${((r.target / mx) * 100).toFixed(1)}%"></span>` : ''}</span></li>`).join('')}</ul>
      ${t ? (() => { const off = d.filter((r) => r.drift != null && Math.abs(r.drift) >= (s.band || 5) / 100); return off.length ? `<p><b>Out of balance</b> by more than ${s.band || 5}%: ${off.map((r) => `${r.name} ${r.move > 0 ? 'short by' : 'over by'} ${whole(Math.abs(r.move))}`).join(', ')}.</p>` : `<p class="small">Within ${s.band || 5}% of your targets.</p>`; })() : '<p class="small">Set target percentages to see how far each class has drifted.</p>'}
      <p class="foot">Holdings are classed by what each investment is mostly in (set on each investment); uninvested money in these accounts is cash.${al.unsplit ? ` ${whole(al.unsplit)} in pots with only a total value is left out (change in Targets).` : ''}</p>`) : '';

    const dc = dividendCalendar(l, today);
    const dmx = Math.max(1, ...dc.months.map((m) => m.total));
    const divs = dc.upcoming.length ? api.fold('Dividends to come', `About ${whole(dc.total)} in the next 12 months`, `
      <div class="stat-row"><div><span>Expected</span><b>${whole(dc.total)}</b></div><div><span>Last 12 months</span><b>${whole(dc.lastYear)}</b></div></div>
      <div class="divcal">${dc.months.map((m) => `<div class="dm ${m.total ? '' : 'none'}" title="${m.items.map((i) => esc(i.name)).join(', ')}"><span class="dm-bar" style="height:${Math.max(m.total ? 6 : 2, (m.total / dmx) * 64).toFixed(0)}px"></span><b>${m.total ? whole(m.total).replace('£', '£') : ''}</b><small>${monthName(m.month)}</small></div>`).join('')}</div>
      <ul class="kv">${dc.upcoming.slice(0, 6).map((u) => `<li><span>${esc(u.name)}<small> about ${fmtDate(u.date)}${accountById(l, u.account)?.name !== u.name ? ` · ${esc(accountById(l, u.account)?.name || '')}` : ''}</small></span><b>${whole(u.amount)}</b></li>`).join('')}</ul>
      <p class="foot">Estimated from last year's payments on the same dates, scaled to the units you hold now. Companies can change or skip dividends.</p>`) : '';
    return perf + alloc + divs;
  };
  actions.pfSet = (el) => setInv({ [el.dataset.f]: el.value || null });
  actions.pfTargets = () => {
    const s = inv(), t = s.targets || { equity: 60, bond: 30, cash: 10 };
    const w = api.modal('Target allocation', `<form class="form"><p class="small">What share of your investments you want in each. They don't have to add up to 100; they're scaled.</p>
      ${Object.entries(ASSET_CLASSES).map(([k, v]) => `<label><span>${v} %</span><input name="${k}" inputmode="decimal" value="${t[k] ?? ''}"></label>`).join('')}
      <label><span>Pension pots with only a total value count as</span><select name="potAsset"><option value="">Leave out</option>${Object.entries(ASSET_CLASSES).map(([k, v]) => `<option value="${k}" ${s.potAsset === k ? 'selected' : ''}>${v}</option>`).join('')}</select></label>
      <label><span>Warn when off by more than (%)</span><input name="band" inputmode="decimal" value="${s.band || 5}"></label>
      <div class="buttons">${s.targets ? '<button type="button" class="danger" data-del>Remove targets</button>' : ''}<button class="primary">Save</button></div></form>`);
    const form = $('form', w);
    $('[data-del]', form)?.addEventListener('click', () => { setInv({ targets: null }); api.closeModal(); });
    form.addEventListener('submit', (e) => {
      e.preventDefault();
      const targets = Object.fromEntries(Object.keys(ASSET_CLASSES).map((k) => [k, Math.max(0, parseFloat(form[k].value) || 0)]).filter(([, v]) => v));
      setInv({ targets: Object.keys(targets).length ? targets : null, band: Math.max(1, parseFloat(form.band.value) || 5), potAsset: form.potAsset.value || null });
      api.closeModal();
    });
  };
}
