// Accounts › At a glance: the home screen boiled down to what matters this month, beside the full list
// of accounts. Chosen per device (a phone can show At a glance while a computer shows every account).
import { todayISO, fmt, fmtDate, accountById } from './ledger.js';
import { monthlyReport } from './reports.js';
import { upcoming } from './plan.js';

const KEY = 'mfs.homeMode';
export const homeMode = () => { try { return localStorage.getItem(KEY) || 'all'; } catch { return 'all'; } };
export const setHomeMode = (m) => { try { localStorage.setItem(KEY, m); } catch { /* private mode: for this visit only */ } };

export function installGlance(api) {
  const { esc, actions } = api;
  const L = () => api.L;
  const whole = (p) => '£' + Math.round(Math.abs(p) / 100).toLocaleString('en-GB');

  // spending this month so far, against the same days of last month
  function month() {
    const l = L(), today = todayISO(), d = +today.slice(8);
    const start = today.slice(0, 8) + '01';
    const prev = new Date(Date.UTC(+today.slice(0, 4), +today.slice(5, 7) - 2, 1)).toISOString().slice(0, 10);
    const prevDays = new Date(Date.UTC(+prev.slice(0, 4), +prev.slice(5, 7), 0)).getUTCDate();
    const prevTo = prev.slice(0, 8) + String(Math.min(d, prevDays)).padStart(2, '0');
    const now = monthlyReport(l, { from: start, to: today }), then = monthlyReport(l, { from: prev, to: prevTo });
    const spent = -(now.totals.spending[0] || 0), before = -(then.totals.spending[0] || 0), income = now.totals.income[0] || 0;
    return { spent, before, income, top: now.spending.slice(0, 3).map((r) => ({ name: r.name, v: -r.total })), label: new Date(today).toLocaleDateString('en-GB', { month: 'long' }) };
  }

  api.glanceView = ({ todo = '', pins = '' }) => {
    const l = L(), today = todayISO();
    const M = month();
    const diff = M.spent - M.before;
    const up = upcoming(l, today, 14).rows.slice(0, 5);
    const spendCard = `<section class="card gl-card"><div class="gl-head"><h2>${M.label} so far</h2><a class="link" href="#/reports">Reports</a></div>
      ${M.spent || M.income ? `<div class="stat-row"><div><span>Spent</span><b>${whole(M.spent)}</b></div><div><span>Came in</span><b>${whole(M.income)}</b></div><div><span>On last month</span><b class="${diff > 0 ? 'neg' : 'pos'}">${M.before ? `${diff > 0 ? '+' : '−'}${whole(diff)}` : '—'}</b></div></div>
        ${M.top.length ? `<ul class="gl-list">${M.top.map((r) => `<li><span>${esc(r.name)}</span><b>${whole(r.v)}</b></li>`).join('')}</ul>` : ''}
        <p class="small">${M.before ? `Last month, by the same day: ${whole(M.before)}.` : ''}</p>` : '<p class="small">Nothing spent yet this month.</p>'}</section>`;
    const comingCard = `<section class="card gl-card"><div class="gl-head"><h2>Coming up</h2><a class="link" href="#/bills">All</a></div>
      ${up.length ? `<ul class="gl-list">${up.map((e) => { const a = accountById(l, e.txn.account); return `<li><span>${esc(e.txn.payee || 'Payment')}<small>${fmtDate(e.date)}${a ? ` · ${esc(a.name)}` : ''}</small></span><b class="${e.txn.amount < 0 ? '' : 'pos'}">${fmt(e.txn.amount)}</b></li>`; }).join('')}</ul>` : '<p class="small">Nothing due in the next two weeks.</p>'}</section>`;
    // the income plan, in one line, with the chance it lasts if it's been worked out
    let planCard = '';
    if (l.settings?.dob && api.targetLine) planCard = api.targetLine();
    return `${todo}
      ${spendCard}
      ${comingCard}
      ${planCard}
      ${pins}
      <p class="center"><button class="link" data-act="homeMode" data-v="all">Show all accounts</button></p>`;
  };
  actions.homeMode = (el) => { setHomeMode(el.dataset.v); api.render(); window.scrollTo?.(0, 0); };
}
