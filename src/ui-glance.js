// Accounts › At a glance: the home screen boiled down to what matters this month, beside the full list
// of accounts. Chosen per device (a phone can show At a glance while a computer shows every account).
import { todayISO, fmt, fmtDate, accountById } from './ledger.js';
import { monthlyReport } from './reports.js';
import { upcoming, budgetStatus } from './plan.js';
import { allowances } from './allow.js';
import { coupleOn } from './couple.js';

// the cards on At a glance, and their order, chosen per device
const CARDS_KEY = 'mfs.glanceCards';
export const GLANCE_CARDS = {
  todo: ['To do', 'Inbox, check-up, reminders'], month: ['This month', 'Spending against last month'], coming: ['Coming up', 'The next 14 days'],
  plan: ['Your plan', 'Income and odds in one line'], fav: ['Favourites', 'Accounts you starred'], allow: ['Allowances', 'What to do before 5 April'],
  shares: ['Your shares', "Value today and the latest move"], budget: ['Budgets', 'Over or under, by category'], house: ['Household', 'You and your partner together'],
};
export const GLANCE_DEFAULT = ['todo', 'month', 'coming', 'plan', 'fav'];
export const glanceCards = () => { try { const v = JSON.parse(localStorage.getItem(CARDS_KEY) || 'null'); return Array.isArray(v) ? v.filter((k) => GLANCE_CARDS[k]) : GLANCE_DEFAULT; } catch { return GLANCE_DEFAULT; } };
export const setGlanceCards = (v) => { try { if (v) localStorage.setItem(CARDS_KEY, JSON.stringify(v)); else localStorage.removeItem(CARDS_KEY); } catch { /* private mode */ } };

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
    const cards = {
      todo: () => todo, month: () => spendCard, coming: () => comingCard, plan: () => planCard, fav: () => pins,
      allow: () => allowCard(), shares: () => sharesCard(), budget: () => budgetCard(), house: () => (coupleOn(l) && api.coupleLine ? api.coupleLine() : ''),
    };
    const html = glanceCards().map((k) => { try { return cards[k]?.() || ''; } catch { return ''; } }).join('\n');
    return `${html}
      <p class="center gl-foot"><button class="link" data-act="homeMode" data-v="all">Show all accounts</button> <a class="link" href="#/glance">Arrange cards</a></p>`;
  };
  const allowCard = () => {
    const A = allowances(L(), todayISO()), isa = A.rows.find((r) => r.id === 'isa'), top = A.suggestions[0];
    return `<section class="card gl-card"><div class="gl-head"><h2>Allowances</h2><a class="link" href="#/allowances">All</a></div>
      <ul class="gl-list"><li><span>ISA left<small>${A.days} days to 5 April</small></span><b>${whole(Math.max(0, isa.limit - isa.used))}</b></li>${top ? `<li><span>${esc(top.title)}</span><b class="small">${esc(top.tag || '')}</b></li>` : ''}</ul></section>`;
  };
  const sharesCard = () => {
    const H = api.sharesHeld ? api.sharesHeld() : [];
    if (!H.length) return '';
    const l = L(), total = H.reduce((t, x) => t + x.value, 0);
    let move = 0;
    for (const x of H) { const ps = l.prices.filter((p) => p.security === x.sec.id).sort((a, b) => b.date.localeCompare(a.date)); if (ps[1]) move += Math.round(x.units * (ps[0].price - ps[1].price) * 100); }
    return `<section class="card gl-card"><div class="gl-head"><h2>Your shares</h2><a class="link" href="#/shares">Investments</a></div>
      <div class="stat-row"><div><span>Value</span><b>${whole(total)}</b></div><div><span>Latest move</span><b class="${move < 0 ? 'neg' : 'pos'}">${move ? `${move > 0 ? '+' : '−'}${whole(move)}` : '—'}</b></div></div>
      <ul class="gl-list">${H.slice(0, 3).map((x) => `<li><span>${esc(x.sec.name)}</span><b>${whole(x.value)}</b></li>`).join('')}</ul></section>`;
  };
  const budgetCard = () => {
    const l = L(); if (!l.budgets?.length) return '';
    const t = todayISO(), B = budgetStatus(l, t.slice(0, 8) + '01', t).slice(0, 4);
    return `<section class="card gl-card"><div class="gl-head"><h2>Budgets</h2><a class="link" href="#/reports/budgets">All</a></div>
      <ul class="gl-list">${B.map((b) => `<li><span>${esc(b.label)}<small>${whole(b.spent)} of ${whole(b.limit)}</small></span><b class="${b.left < 0 ? 'neg' : ''}">${b.left < 0 ? `${whole(b.left)} over` : `${whole(b.left)} left`}</b></li>`).join('')}</ul></section>`;
  };

  // Arrange At a glance (#/glance)
  api.views.glance = () => {
    const on = glanceCards(), off = Object.keys(GLANCE_CARDS).filter((k) => !on.includes(k));
    return `<header><a href="#/" class="back">‹ Accounts</a><button class="link" data-act="glReset">Reset</button></header><h1 class="pad">Arrange At a glance</h1>
      <p class="pad small ip-intro al-first">Choose the cards and their order. Each device keeps its own.</p>
      <h2 class="pad ip-h">Showing</h2><ul class="list gl-arr">${on.map((k, i) => `<li><span class="p"><b>${GLANCE_CARDS[k][0]}</b><small>${GLANCE_CARDS[k][1]}</small></span>
        <span class="ru-move"><button class="icon" data-act="glMove" data-k="${k}" data-v="-1" ${i ? '' : 'disabled'} aria-label="Move ${GLANCE_CARDS[k][0]} up">↑</button><button class="icon" data-act="glMove" data-k="${k}" data-v="1" ${i < on.length - 1 ? '' : 'disabled'} aria-label="Move ${GLANCE_CARDS[k][0]} down">↓</button><button class="icon" data-act="glHide" data-k="${k}" aria-label="Hide ${GLANCE_CARDS[k][0]}">✕</button></span></li>`).join('') || '<li class="empty">No cards</li>'}</ul>
      ${off.length ? `<h2 class="pad ip-h">More cards</h2><ul class="list gl-arr">${off.map((k) => `<li><span class="p"><b>${GLANCE_CARDS[k][0]}</b><small>${GLANCE_CARDS[k][1]}${k === 'house' && !coupleOn(L()) ? '. Shows when planning as a couple' : ''}</small></span><button data-act="glShow" data-k="${k}">Add</button></li>`).join('')}</ul>` : ''}
      <p class="foot pad">All accounts stays as it is. Reset puts back the standard set.</p>`;
  };
  actions.glMove = (el) => { const on = glanceCards(), i = on.indexOf(el.dataset.k), j = i + +el.dataset.v; if (i < 0 || j < 0 || j >= on.length) return; [on[i], on[j]] = [on[j], on[i]]; setGlanceCards(on); api.render(); };
  actions.glHide = (el) => { setGlanceCards(glanceCards().filter((k) => k !== el.dataset.k)); api.render(); };
  actions.glShow = (el) => { setGlanceCards([...glanceCards(), el.dataset.k]); api.render(); };
  actions.glReset = () => { setGlanceCards(null); api.render(); };
  actions.homeMode = (el) => { setHomeMode(el.dataset.v); api.render(); window.scrollTo?.(0, 0); };
}
