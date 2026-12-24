// Custom reports (Reports › Custom): by month, this year vs last, by payee. Saved reports, CSV and print.
import { uid, fmt, fmtDate, todayISO, taxYearOf, taxYearRange, taxYearLabel } from './ledger.js';
import { monthlyReport, compareReport, payeeReport, toCSV } from './reports.js';
import { monthLabel } from './charts.js';

export function installReports(api) {
  const { esc, $, actions } = api;
  const L = () => api.L;
  const KEY = 'customReport';
  const TYPES = { monthly: 'Income and spending by month', compare: 'This period against a year earlier', payee: 'Spending and income by payee' };
  const PERIODS = { ty: 'This tax year', lty: 'Last tax year', cy: 'This calendar year', ly: 'Last calendar year', m12: 'Last 12 months', custom: 'Choose dates' };
  const def = { type: 'monthly', period: 'ty', group: true, account: '', from: '', to: '' };
  const get = () => { try { return { ...def, ...JSON.parse(sessionStorage.getItem(KEY)) }; } catch { return { ...def }; } };
  const set = (p) => sessionStorage.setItem(KEY, JSON.stringify({ ...get(), ...p }));
  function range(st) {
    const today = todayISO(), y = +today.slice(0, 4), ty = taxYearOf(today);
    const clip = ([a, b]) => [a, b > today ? today : b];
    switch (st.period) {
      case 'ty': return clip(taxYearRange(ty));
      case 'lty': return taxYearRange(ty - 1);
      case 'cy': return [`${y}-01-01`, today];
      case 'ly': return [`${y - 1}-01-01`, `${y - 1}-12-31`];
      case 'm12': { const d = new Date(Date.parse(today)); d.setUTCMonth(d.getUTCMonth() - 11); return [d.toISOString().slice(0, 8) + '01', today]; }
      default: return [st.from || `${y}-01-01`, st.to || today];
    }
  }
  const m = (v) => (v ? fmt(v) : '—');

  function build(st) {
    const l = L(), [from, to] = range(st);
    const opts = { from, to, account: st.account, group: st.group };
    if (st.type === 'monthly') {
      const r = monthlyReport(l, opts);
      const head = ['Category', ...r.months.map((k) => monthLabel(k, r.months.length > 12)), 'Total', 'Average'];
      const avg = (x) => Math.round(x / r.months.length);
      const row = (x) => [x.name, ...x.cells, x.total, avg(x.total)];
      const tot = (label, cells) => [label, ...cells, cells.reduce((a, b) => a + b, 0), avg(cells.reduce((a, b) => a + b, 0))];
      const body = [
        { section: 'Income' }, ...r.income.map(row).map((c) => ({ cells: c })), { cells: tot('Total income', r.totals.income), total: true },
        { section: 'Spending' }, ...r.spending.map(row).map((c) => ({ cells: c })), { cells: tot('Total spending', r.totals.spending), total: true },
        { cells: tot('Net', r.totals.net), total: true, net: true },
      ];
      return { head, body, from, to };
    }
    if (st.type === 'compare') {
      const r = compareReport(l, opts);
      const head = ['Category', `${fmtDate(r.from)} to ${fmtDate(r.to)}`, `${fmtDate(r.prevFrom)} to ${fmtDate(r.prevTo)}`, 'Change', '%'];
      const body = r.rows.map((x) => ({ cells: [x.name, x.now, x.before, x.change, x.pct == null ? '' : `${x.pct >= 0 ? '+' : ''}${Math.round(x.pct * 100)}%`], better: x.change > 0 }));
      const sum = (k) => r.rows.reduce((s, x) => s + x[k], 0);
      body.push({ cells: ['Net', sum('now'), sum('before'), sum('now') - sum('before'), ''], total: true });
      return { head, body, from, to };
    }
    const r = payeeReport(l, opts);
    return { head: ['Payee', 'Payments', 'Money out', 'Money in', 'Last'], body: r.map((x) => ({ cells: [x.name, x.count, x.out, x.in, x.last] })), from, to, payee: true };
  }

  function table(rep) {
    const cell = (c, i) => (i === 0 ? `<th scope="row">${esc(c)}</th>` : typeof c === 'number' ? `<td class="${c < 0 ? 'neg' : ''}">${rep.payee && i === 1 ? c : m(c)}</td>` : `<td>${esc(/^\d{4}-\d{2}-\d{2}$/.test(c) ? fmtDate(c) : c)}</td>`);
    return `<div class="rep-wrap"><table class="rep"><thead><tr>${rep.head.map((h, i) => `<th${i ? '' : ' class="sticky"'}>${esc(h)}</th>`).join('')}</tr></thead><tbody>
      ${rep.body.map((r) => (r.section ? `<tr class="sec"><th colspan="${rep.head.length}">${r.section}</th></tr>` : `<tr class="${r.total ? 'tot' : ''}">${r.cells.map(cell).join('')}</tr>`)).join('') || `<tr><td colspan="${rep.head.length}">Nothing in this period.</td></tr>`}
      </tbody></table></div>`;
  }

  api.reportTabs.push({ id: 'custom', label: 'Custom', render: () => {
    const l = L(), st = get();
    const rep = build(st);
    const saved = l.reports || [];
    return `${saved.length ? `<div class="saved-reps">${saved.map((r) => `<button class="chip-btn" data-act="repOpen" data-id="${r.id}">${esc(r.name)}</button>`).join('')}</div>` : ''}
      <section class="card rep-opts no-print">
        <label class="mode"><span>Report</span><select data-act="repSet" data-f="type">${Object.entries(TYPES).map(([k, v]) => `<option value="${k}" ${st.type === k ? 'selected' : ''}>${v}</option>`).join('')}</select></label>
        <div class="grid">
          <label><span>Period</span><select data-act="repSet" data-f="period">${Object.entries(PERIODS).map(([k, v]) => `<option value="${k}" ${st.period === k ? 'selected' : ''}>${v}</option>`).join('')}</select></label>
          <label><span>Account</span><select data-act="repSet" data-f="account"><option value="">All accounts</option>${l.accounts.map((a) => `<option value="${a.id}" ${st.account === a.id ? 'selected' : ''}>${esc(a.name)}</option>`).join('')}</select></label>
          ${st.period === 'custom' ? `<label><span>From</span><input type="date" data-on="change" data-act="repSet" data-f="from" value="${esc(st.from)}"></label><label><span>To</span><input type="date" data-on="change" data-act="repSet" data-f="to" value="${esc(st.to)}"></label>` : ''}
        </div>
        ${st.type !== 'payee' ? `<label class="check"><input type="checkbox" data-act="repGroup" ${st.group ? 'checked' : ''}> Group sub-categories (Bills instead of Bills: Energy, Bills: Water…)</label>` : ''}
        <div class="btn-row"><button data-act="repSave">Save report</button><button data-act="repCsv">Export CSV</button><button data-act="repPrint">Print or PDF</button></div>
      </section>
      <section class="card report print-doc"><div class="report-head"><h2>${esc(TYPES[st.type])}</h2><span class="small">${fmtDate(rep.from)} to ${fmtDate(rep.to)}</span></div>
        ${table(rep)}
        <p class="foot">Amounts in pounds. Transfers between your own accounts and share purchases and sales aren't counted. Split transactions count under each of their categories.</p></section>`;
  } });
  actions.repSet = (el) => { set({ [el.dataset.f]: el.value }); api.render(); };
  actions.repGroup = (el) => { set({ group: el.checked }); api.render(); };
  actions.repSave = () => {
    const name = prompt('Name this report', TYPES[get().type]);
    if (!name?.trim()) return;
    api.store.apply({ type: 'upsertReport', report: { id: uid('rp'), name: name.trim(), ...get() } });
    api.toast('Report saved');
  };
  api.openReport = (id) => { const r = (L().reports || []).find((x) => x.id === id); if (!r) return; const { id: _i, name, ...st } = r; sessionStorage.setItem(KEY, JSON.stringify(st)); sessionStorage.setItem('repLast', id); location.hash = '#/reports/custom'; };
  actions.repOpen = (el) => {
    const r = (L().reports || []).find((x) => x.id === el.dataset.id);
    if (!r) return;
    const { id, name, ...st } = r;
    if (sessionStorage.getItem('repLast') === id && confirm(`Delete the saved report “${name}”?`)) { api.store.apply({ type: 'deleteReport', id }); sessionStorage.removeItem('repLast'); return; }
    sessionStorage.setItem('repLast', id);
    sessionStorage.setItem(KEY, JSON.stringify(st)); api.render();
    api.toast(`${name} · tap again to delete it`);
  };
  actions.repCsv = () => {
    const st = get(), rep = build(st);
    const rows = [rep.head, ...rep.body.map((r) => (r.section ? [r.section] : r.cells.map((c, i) => (typeof c === 'number' && !(rep.payee && i === 1) ? (c / 100).toFixed(2) : c))))];
    const blob = new Blob(['\uFEFF' + toCSV(rows)], { type: 'text/csv' });
    const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = `${TYPES[st.type]} ${rep.from} to ${rep.to}.csv`; a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 5000);
  };
  actions.repPrint = () => window.print();
}
