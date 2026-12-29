// Tax tab: allowances, estimated tax, and a printable tax-year summary for self assessment.
import { fmt, fmtDate, todayISO, parseMoney, taxYearOf, taxYearLabel, taxYearRange, taxYearsWithData, taxYearReport } from './ledger.js';
import { cgtReport, pensionContributions } from './invest.js';
import { estimateTax, taxRates } from './tax.js';
import { BRAND, seal } from './brand.js';

export function installTax(api) {
  const { esc, $, actions, views } = api;
  const L = () => api.L;
  const pctx = (r) => `${+(r * 100).toFixed(2)}%`;

  const chosenYear = () => {
    const l = L(), today = todayISO(), years = taxYearsWithData(l, today);
    const c = +sessionStorage.getItem('taxYear');
    return years.includes(c) ? c : taxYearOf(today);
  };
  const otherIncome = (y) => L().settings?.income?.[y] ?? null;

  function estimateFor(y) {
    const l = L();
    const rep = taxYearReport(l, y);
    const cg = cgtReport(l, y);
    const other = otherIncome(y);
    return { rep, cg, other, est: estimateTax(y, { other: other || 0, savings: Math.max(0, rep.interest), dividends: Math.max(0, rep.dividend), gains: Math.max(0, cg.net), scot: !!L().settings?.scottish }) };
  }

  api.reportTabs.push({ id: 'tax', label: 'Tax', render: () => {
    const l = L(), today = todayISO();
    const y = chosenYear();
    const { est, other } = estimateFor(y);
    const R = taxRates(y);
    return `${api.taxPromptsCard ? api.taxPromptsCard(y) : ''}${api.taxCard(l, y, today)}
      <section class="card report tax-est"><div class="report-head"><h2>Estimated tax</h2><span class="small">${taxYearLabel(y)}</span></div>
        <label class="taxband"><span>Other taxable income for the year (salary, pensions, rent), before tax</span>
          <input class="inc-in" inputmode="decimal" data-on="change" data-act="taxIncome" data-y="${y}" value="${other != null ? (other / 100).toFixed(0) : ''}" placeholder="£"></label>
        ${other == null ? '<p class="notice-inline">Enter your other income to estimate the tax. It decides your tax band and allowances.</p>' : `
        <table class="tbl"><thead><tr><th></th><th>Income</th><th>Tax-free</th><th>Tax</th></tr></thead><tbody>
          <tr><td>Savings interest<small>${est.savings.parts.map((p) => `${fmt(p.amount)} at ${pctx(p.rate)}`).join(', ') || 'All within allowances'}</small></td><td>${fmt(est.savings.income)}</td><td>${fmt(est.savings.startingRate + est.savings.psa)}</td><td>${fmt(est.savings.tax)}</td></tr>
          <tr><td>Dividends<small>${est.dividends.parts.map((p) => `${fmt(p.amount)} at ${pctx(p.rate)}`).join(', ') || 'All within allowances'}</small></td><td>${fmt(est.dividends.income)}</td><td>${fmt(est.dividends.allowance)}</td><td>${fmt(est.dividends.tax)}</td></tr>
          <tr><td>Capital gains<small>Exemption ${fmt(R.cgtExempt)}; rates ${R.cgt.map(pctx).join(' and ')}</small></td><td>${fmt(est.gains.net)}</td><td>${fmt(est.gains.exempt)}</td><td>${fmt(est.gains.tax)}</td></tr>
          <tr class="tot"><td>On savings, dividends and gains</td><td></td><td></td><td>${fmt(est.investmentTax)}</td></tr>
        </tbody></table>
        <p class="small">That puts you in the <b>${est.band} rate</b> band, with a personal allowance of ${fmt(est.personalAllowance)}. Tax on your other income (about ${fmt(est.other.tax)}) is usually collected through PAYE, so it isn't in the total.</p>`}
        <p class="foot">Rates for England, Wales and Northern Ireland. Savings and dividend rates apply across the UK, but Scottish taxpayers' bands differ, so treat this as a rough guide. Dividend rates are ${R.dividends.map(pctx).join(', ')} for ${taxYearLabel(y)}; savings rates are ${R.savings.map(pctx).join(', ')}${y >= 2027 ? ' (announced at Budget 2026, subject to legislation)' : ''}. Not tax advice.</p>
        <a class="btn primary wide-btn" href="#/sa/${y === taxYearOf(today) ? y - 1 : y}">Self Assessment: figures for each box</a>
        <a class="btn wide-btn" href="#/taxsummary/${y}">Tax-year summary to print</a>
      </section>`;
  } });
  actions.taxIncome = (el) => {
    const v = parseMoney(el.value);
    const income = { ...(L().settings?.income || {}) };
    if (v === null) delete income[el.dataset.y]; else income[el.dataset.y] = Math.abs(v);
    api.store.apply({ type: 'setSettings', settings: { income } });
  };

  // ---------------- printable summary
  views.taxsummary = (yArg) => {
    const l = L(), y = +yArg || chosenYear();
    const [from, to] = taxYearRange(y);
    const { rep, cg, est, other } = estimateFor(y);
    const pc = pensionContributions(l, y);
    const taxable = rep.accounts.filter((a) => !a.taxFree);
    const free = rep.accounts.filter((a) => a.taxFree);
    const row = (a) => `<tr><td>${esc(a.account.name)}${a.account.institution ? `<small>${esc(a.account.institution)}</small>` : ''}</td><td>${fmt(a.interest)}</td><td>${fmt(a.dividend)}</td></tr>`;
    return `<div class="no-print"><header><a href="#/reports/tax" class="back">‹ Reports</a></header></div>
      <article class="card print-doc">
        <div class="doc-head">${seal('lg')}<div><h1>Tax year ${taxYearLabel(y)}</h1><p class="small">${fmtDate(from)} to ${fmtDate(to)} · ${BRAND.name} · prepared ${fmtDate(todayISO())}</p></div></div>
        <button class="primary no-print" data-act="printDoc">Print or save as PDF</button>
        <h2>Savings interest and dividends (taxable accounts)</h2>
        ${taxable.length ? `<table class="tbl"><thead><tr><th>Account</th><th>Interest</th><th>Dividends</th></tr></thead><tbody>${taxable.map(row).join('')}<tr class="tot"><td>Total</td><td>${fmt(rep.interest)}</td><td>${fmt(rep.dividend)}</td></tr></tbody></table>` : '<p class="small">None recorded.</p>'}
        ${free.length ? `<h2>Tax-free accounts (not reported)</h2><table class="tbl"><tbody>${free.map(row).join('')}</tbody></table>` : ''}
        <h2>Capital gains</h2>
        ${cg.disposals.length ? `<table class="tbl"><thead><tr><th>Disposal</th><th>Proceeds</th><th>Cost</th><th>Gain</th></tr></thead><tbody>${cg.disposals.map((d) => `<tr><td>${esc(d.security?.name || '?')}<small>${fmtDate(d.date)} · ${(+d.units).toLocaleString('en-GB')} units</small></td><td>${fmt(d.proceeds)}</td><td>${fmt(d.cost)}</td><td>${fmt(d.gain)}</td></tr>`).join('')}
          <tr class="tot"><td>Gains ${fmt(cg.gains)}, losses ${fmt(cg.losses)}</td><td>${fmt(cg.proceeds)}</td><td></td><td>${fmt(cg.net)}</td></tr></tbody></table>
          <p class="small">Annual exempt amount ${fmt(cg.aea)}. Taxable gain ${fmt(cg.taxable)}.</p>` : '<p class="small">No disposals in taxable accounts.</p>'}
        <h2>Pension contributions</h2>
        ${pc.rows.length ? `<table class="tbl"><thead><tr><th>Pension</th><th>You paid</th><th>Gross</th></tr></thead><tbody>${pc.rows.map((r) => `<tr><td>${esc(r.account.name)}${r.ras ? '<small>Relief at source</small>' : ''}</td><td>${fmt(r.personal + r.other)}</td><td>${fmt(r.gross)}</td></tr>`).join('')}</tbody></table>
          <p class="small">Higher and additional rate taxpayers can claim extra relief on relief-at-source contributions through their return.</p>` : '<p class="small">None recorded.</p>'}
        <h2>Gift Aid donations</h2><p>${rep.giftaid ? fmt(rep.giftaid) + ' paid (net). Gross value with basic-rate tax added: ' + fmt(Math.round(rep.giftaid * 1.25)) + '.' : 'None recorded. Mark a category as Gift Aid in More › Categories to include donations.'}</p>
        <h2>ISA subscriptions</h2><p>${fmt(rep.isaSubs)} paid into ISAs (allowance £20,000).</p>
        ${other != null ? `<h2>Estimated tax on savings, dividends and gains</h2><p>${fmt(est.investmentTax)}, based on other income of ${fmt(other)} (${est.band} rate).</p>` : ''}
        <p class="foot">Prepared from the records in ${BRAND.name}. Figures depend on transactions being categorised as interest, dividends or Gift Aid, and accounts being marked correctly for tax. Check them against your statements and tax certificates before filing. Not tax advice.</p>
      </article>`;
  };
  actions.printDoc = () => window.print();
  api.chosenTaxYear = chosenYear;
}
