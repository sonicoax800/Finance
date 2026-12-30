// Allowances this tax year: every allowance in one place, with what's worth doing before 5 April.
import { todayISO, taxYearLabel, fmtDate } from './ledger.js';
import { allowances } from './allow.js';

export function installAllow(api) {
  const { esc, views } = api;
  const gbp = (p) => '£' + Math.round((p || 0) / 100).toLocaleString('en-GB');

  views.allowances = () => {
    const today = todayISO();
    const A = allowances(api.L, today);
    const sug = A.suggestions.map((s) => `<li class="al-sug">
        <div class="al-sug-top"><b>${esc(s.title)}</b>${s.tag ? `<span class="al-tag">${esc(s.tag)}</span>` : ''}</div>
        <p>${esc(s.body)}</p>${s.href ? `<a href="${s.href}">${esc(s.link || 'Open')} ›</a>` : ''}</li>`).join('');
    const row = (r) => `<li class="al-row ${r.state}"><a href="${r.href}">
        <div class="al-row-top"><b>${esc(r.name)}</b><span>${gbp(r.used)} of ${gbp(r.limit)}</span></div>
        <div class="al-track" role="img" aria-label="${r.pct}% used"><i style="width:${r.pct}%"></i></div>
        ${r.warn ? `<small class="al-warn">${esc(r.warn)}</small>` : r.limit && r.left ? `<small>${gbp(r.left)} left${r.note ? '. ' + esc(r.note) : ''}</small>` : r.note ? `<small>${esc(r.note)}</small>` : ''}</a></li>`;
    return `<header><a href="#/more" class="back">‹ More</a><a class="link" href="#/help/allowances">Help</a></header>
      <h1 class="pad">Allowances, ${taxYearLabel(A.year)}</h1>
      <p class="al-sub">${A.days} day${A.days === 1 ? '' : 's'} left, to ${fmtDate(A.end)}</p>
      ${sug ? `<h2 class="pad al-h al-first">Worth doing before 5 April</h2><ul class="al-sugs">${sug}</ul>` : `<section class="card al-first"><p class="small">Nothing to suggest just now: your allowances are in good shape.</p></section>`}
      <h2 class="pad al-h">Each allowance</h2>
      <section class="card"><ul class="al-rows">${A.rows.map(row).join('')}</ul></section>
      ${A.bandKnown ? '' : `<p class="pad small">Using the basic-rate savings allowance. Set your tax band on the <a href="#/reports/tax">Tax report</a> for the right figure.</p>`}
      <p class="foot pad">Worked out from your accounts, pensions and gifts in this app. Money held elsewhere isn't counted. Every allowance starts again on 6 April. A guide, not advice.</p>`;
  };

}
