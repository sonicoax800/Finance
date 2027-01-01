import {
  ACCOUNT_TYPES, FREQUENCIES, uid, fmt, fmtDate, todayISO, parseMoney, addFrequency, accountById, categoryName,
  findOrCreateCategory, findPayee, registerFor, balanceOf, dueSchedules, scheduleTxn, autoEnterOps,
  findTransferPairs, mergePair, emptyLedger, applyOp, isTaxFree, categoryTax, TAX_TAGS, taxYearOf, taxYearLabel, taxYearRange,
  taxYearReport, taxYearsWithData, PSA, dividendAllowance, ISA_ALLOWANCE, cashflow, spendingByCategory, parts,
  monthsBetween, CURRENCIES, BASE, currencyOf, rateOf, toBase, missingRates, received, inNetWorth, categoryDetail, searchTransactions,
  payeeKey, fmtWhole, fmtDateShort,
} from './ledger.js';
import { readWorkbook, guessMapping, headerLabels, buildAccountImport, buildExport, detectDetails } from './excel.js';
import { parseQIF, buildQifImport, exportQIF, toWindows1252 } from './qif.js';
import { BRAND, seal } from './brand.js';
// Help text is loaded the first time Help is opened
let HELP = null, TOPICS = [], GOOD_TO_KNOW = '';
const HELP_FOR = { pensions: 'pensions', '': 'accounts', acct: 'registers', bills: 'scheduled', search: 'search', reports: 'reports', more: 'start' };
import { lineChart, pairedBars, sparkline, compact, monthLabel, bars, symbol } from './charts.js';
import { netWorthSeries, valueOf, isValued, hasHoldings } from './invest.js';
import { installInvest } from './ui-invest.js';
import { installMoney } from './ui-money.js';
import { installPlan } from './ui-plan.js';
import { installTax } from './ui-tax.js';
import { installSafety } from './ui-safety.js';
import { installArchive } from './ui-archive.js';
import { installReports } from './ui-reports.js';
import { installTidy } from './ui-tidy.js';
import { installLoans } from './ui-loans.js';
import { fillSimilar } from './bankimport.js';
import { installHealth } from './ui-health.js';
import { installPension } from './ui-pension.js';
import { installInsights } from './ui-insights.js';
import { installTaxPlan } from './ui-taxplan.js';
import { installPortfolio } from './ui-portfolio.js';
import { installRecords } from './ui-records.js';
import { installSetup } from './ui-setup.js';
import { installInbox } from './ui-inbox.js';
import { installPay } from './ui-pay.js';
import { installShares } from './ui-shares.js';
import { installGlance, homeMode } from './ui-glance.js';
import { installDeleteRange } from './ui-delrange.js';
import { installAllow } from './ui-allow.js';
import { installCouple } from './ui-couple.js';
import { installFlow } from './ui-flow.js';
import { installScore } from './ui-score.js';
import { installRules } from './ui-rules.js';
import { installDocs } from './ui-docs.js';
import { installFees } from './ui-fees.js';
import { installMoneyIn } from './ui-moneyin.js';
import { installTrades } from './ui-trades.js';
import { installSell } from './ui-sell.js';
import { installHistory } from './ui-history.js';
import { installRenewals } from './ui-renewals.js';
import { installFunds } from './ui-funds.js';
import { installCalendar } from './ui-calendar.js';
import { CHANGES, TAX_CHECKED } from './changes.js';

// Extension points used by the feature modules (ui-*.js).
const views = {};           // route -> (arg) => html
const notices = [];         // () => html, shown on the Accounts screen
const accountPanels = [];   // (account) => html, shown under an account's header
const accountActions = [];  // (account) => html buttons in the account header
const reportTabs = [];      // { id, label, render: () => html }
const moreItems = [];       // { order, html: () => html }
const txnHooks = [];        // (modal, txn, existing) => void, when a transaction is opened
const settingsSections = []; // () => html
const bootHooks = [];       // async () => void, run once after start


const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const $ = (sel, root = document) => root.querySelector(sel);
const $$ = (sel, root = document) => [...root.querySelectorAll(sel)];
const poundsInput = (p) => (p === null || p === undefined ? '' : (Math.abs(p) / 100).toFixed(2));

let store, ctx, importState = null;

const api = {
  get store() { return store; }, get ctx() { return ctx; }, get L() { return store.ledger; },
  esc, $, $$, get actions() { return actions; }, render: (...a) => render(...a), modal: (...a) => modal(...a), closeModal: () => closeModal(), chart: (fn) => chart(fn),
  toast: (m) => toast(m), bind: (r) => bind(r), mountCharts: () => mountCharts(), regRow: (...a) => regRow(...a), resultRow: (r) => resultRow(r),
  period: (...a) => period(...a), openTxn: (...a) => openTxn(...a), categoryOptions: (sel) => categoryOptions(sel), accountOptions: (a, b) => accountOptions(a, b),
  onNewCategory: (sel) => onNewCategory(sel), loadExcelJS: () => loadExcelJS(), decodeFile: (f) => decodeFile(f),
  taxCard: (...a) => taxCard(...a), meter: (...a) => meter(...a), openAccount: (id) => openAccount(id),
  openSchedule: (id, preset) => openSchedule(id, preset), saveSearch: (st) => saveSearch(st), viewAttachment: (x) => viewAttachment(x),
  views, notices, accountPanels, accountActions, reportTabs, moreItems, settingsSections, bootHooks, txnHooks,
};

export function startUI(_store, _ctx) {
  store = _store; ctx = _ctx;
  for (const install of [installInvest, installMoney, installPlan, installTax, installSafety, installArchive, installReports, installTidy, installLoans, installHealth, installPension, installInsights, installTaxPlan, installPortfolio, installRecords, installSetup, installInbox, installCalendar, installPay, installShares, installGlance, installDeleteRange, installAllow, installCouple, installFlow, installFunds, installScore, installRules, installDocs, installFees, installMoneyIn, installTrades, installSell, installHistory, installRenewals]) install(api);
  store.on(() => render());
  navStart();
  window.addEventListener('hashchange', () => {
    const back = navTrack();
    closeModal(); render();
    const y = back ? navScroll.get(location.hash) : null;
    if (y != null) window.scrollTo(0, y); else if (!location.hash.startsWith('#/help/')) window.scrollTo(0, 0);
  });
  document.addEventListener('click', (e) => { if (e.target.closest?.('nav.tabs a')) navFromTab = true; }, true);
  let rw = window.innerWidth;
  window.addEventListener('resize', () => { if (Math.abs(window.innerWidth - rw) > 20) { rw = window.innerWidth; mountCharts(); } });
  document.addEventListener('visibilitychange', async () => {
    if (document.visibilityState === 'visible') {
      try { await store.refresh(); runAutoEntries(); } catch (e) { /* offline: keep current copy */ }
    }
  });
  runAutoEntries();
  render();
  for (const h of bootHooks) Promise.resolve(h()).catch(() => {});
}

function runAutoEntries() {
  const ops = autoEnterOps(store.ledger, todayISO()).map((o) => ({ ...o, noUndo: true }));
  if (ops.length) { store.apply(...ops); toast(`Entered ${ops.length} scheduled transaction${ops.length > 1 ? 's' : ''}`); }
}

// ---------------------------------------------------------------- shell
function route() { return (location.hash.slice(2) || '').split('/'); }
const RETIRE_VIEWS = new Set(['pensions', 'pension', 'target', 'odds', 'retire', 'penimport', 'couple', 'oneoffs', 'sale']);

function render() {
  const app = $('#app');
  const [view, arg] = route();
  const L = store.ledger;
  chartJobs = [];
  let body;
  if (views[view]) body = views[view](arg && decodeURIComponent(arg), route().slice(2));
  else if (view === 'acct' && accountById(L, arg)) body = registerView(arg);
  else if (view === 'bills') body = billsView();
  else if (view === 'reports') { if (arg) sessionStorage.setItem('rtab', arg); body = reportsView(); }
  else if (view === 'more') body = moreView();
  else if (view === 'import') body = importView();
  else if (view === 'qif') body = qifView();
  else if (view === 'settings') body = settingsView();
  else if (view === 'search') body = searchView();
  else if (view === 'cat') body = categoryView(decodeURIComponent(arg || ''));
  else if (view === 'help') body = helpView(arg);
  else if (view === 'categories') body = categoriesView();
  else body = accountsView();
  const qa = document.activeElement?.closest?.('form.quick') ? document.activeElement.name : null;
  const qf = $('form.quick'), qv = qf && !focusQuick ? Object.fromEntries([...qf.elements].filter((x) => x.name).map((x) => [x.name, x.value])) : null;
  const scroll = window.scrollY;
  const keepScroll = app.dataset.view === location.hash;
  app.dataset.view = location.hash;
  app.innerHTML = `
    ${ctx.demo ? '<div class="demo">Demo mode: sample data, nothing is saved</div>' : ''}
    <div class="band" aria-hidden="true"></div>
    <main class="${COLS.has(view) ? 'cols' : ''}">${['', 'bills', 'reports', 'more', 'search', 'pensions', 'retire'].includes(view) || (['target', 'odds'].includes(view) && !arg) || (view === 'acct' && !accountById(L, arg)) ? `<div class="brandbar">${seal('sm')}<span>${BRAND.name}</span><a class="help-btn" href="#/help/${HELP_FOR[view] || ''}" aria-label="Help">?</a></div>` : ''}${body}</main>
    <nav class="tabs" aria-label="Sections">
      ${tab('', 'Accounts', 'accounts', view === '' || (view === 'acct' && accountById(L, arg)?.type !== 'pension'))}
      ${tab('pensions', 'Retirement', 'pension', RETIRE_VIEWS.has(view) || (view === 'acct' && accountById(L, arg)?.type === 'pension'))}
      ${tab('bills', 'Scheduled', 'calendar', view === 'bills')}
      ${tab('search', 'Search', 'search', view === 'search')}
      ${tab('reports', 'Reports', 'chart', view === 'reports' || view === 'cat')}
      ${tab('more', 'More', 'more', !['', 'acct', 'bills', 'search', 'reports', 'cat'].includes(view) && !RETIRE_VIEWS.has(view))}
    </nav>
    ${statusPill()}`;
  if (keepScroll) window.scrollTo(0, scroll);
  navDecorate(app);
  bind(app);
  mountCharts();
  const nq = $('form.quick');
  if (qv && nq && keepScroll) for (const [k, v] of Object.entries(qv)) if (nq.elements[k]) nq.elements[k].value = v;
  const qName = focusQuick ? 'payee' : qa;
  focusQuick = false;
  if (qName) $(`form.quick [name=${qName}]`)?.focus();
  $('.sel-bar')?.remove();
  if (view !== 'search') selected = null;
  else if (selected) { document.body.insertAdjacentHTML('beforeend', selBar()); bind($('.sel-bar')); }
}

const ICONS = {
  accounts: '<path d="M3 9.5 12 4l9 5.5M5 10v8m4.67-8v8m4.66-8v8M19 10v8M3 20h18"/>',
  calendar: '<rect x="3.5" y="5" width="17" height="15" rx="2"/><path d="M3.5 10h17M8 3v4m8-4v4"/><circle cx="12" cy="15" r="1.2" fill="currentColor"/>',
  chart: '<path d="M4 20V4m0 16h16"/><path d="m7 15 4-5 3 3 5-6"/>',
  search: '<circle cx="10.5" cy="10.5" r="6"/><path d="m15 15 5 5"/>',
  pension: '<path d="M12 3a6 6 0 0 1 6 6c0 4-6 8-6 8s-6-4-6-8a6 6 0 0 1 6-6Z"/><path d="M12 6.5v5m-2.5-2.5h5"/><path d="M5 21h14"/>',
  more: '<circle cx="5.5" cy="12" r="1.4" fill="currentColor"/><circle cx="12" cy="12" r="1.4" fill="currentColor"/><circle cx="18.5" cy="12" r="1.4" fill="currentColor"/>',
};
const icon = (n) => `<svg viewBox="0 0 24 24" width="24" height="24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${ICONS[n]}</svg>`;
// ---- Back: every screen you drill into gets a back button to where you came from.
// The trail is kept for this session; the tab bar starts a fresh one.
const NAV_KEY = 'mfs-nav';
// Several notes on Accounts become one "To look at" card, one line each
// The same empty state everywhere: what goes here, and a button to add the first one
export function emptyState(text, label = '', attrs = '') {
  return `<div class="empty-state"><p>${text}</p>${label ? `<button class="primary" ${attrs}>${label}</button>` : ''}</div>`;
}
api.emptyState = emptyState;
// A card that folds away, showing its title and one-line headline when closed
export function fold(title, headline, body, { open = false, action = '', id = '' } = {}) {
  return `<details class="card fold" ${open ? 'open' : ''} ${id ? `data-fold="${id}"` : ''}><summary><span class="fold-t"><h2>${title}</h2>${headline ? `<small>${headline}</small>` : ''}</span>${action}</summary><div class="fold-b">${body}</div></details>`;
}
api.fold = fold;
function todoCard(items) {
  if (!items.length) return '';
  if (items.length === 1) return items[0];
  return `<section class="card todo" aria-label="To look at"><h2>To look at <i class="count">${items.length}</i></h2>${items.join('')}</section>`;
}
const TAB_VIEWS = new Set(['', 'bills', 'search', 'reports', 'more', 'pensions']);
const navScroll = new Map();
let navFromTab = false;
const navGet = () => { try { return JSON.parse(sessionStorage.getItem(NAV_KEY)) || []; } catch { return []; } };
const navSet = (n) => sessionStorage.setItem(NAV_KEY, JSON.stringify(n.slice(-30)));
const norm = (h) => (h && h !== '#' ? h : '#/');
const viewOf = (h) => norm(h).replace(/^#\/?/, '').split('/')[0];
// Switching tabs inside a screen (Reports tabs) replaces the step rather than adding one
const sameScreen = (a, b) => viewOf(a) === viewOf(b) && ['reports', 'bills', 'pensions', 'review'].includes(viewOf(a));
function navStart() { const n = navGet(); const h = norm(location.hash); if (n[n.length - 1] !== h) navSet([h]); }
function navTrack() {
  const h = norm(location.hash); let n = navGet(); let back = false;
  navScroll.set(n[n.length - 1], window.scrollY);
  if (navFromTab) n = [h];
  else if (n.length >= 2 && n[n.length - 2] === h) { n.pop(); back = true; }
  else if (n[n.length - 1] === h) { /* same place */ }
  else if (n.length && sameScreen(n[n.length - 1], h)) n[n.length - 1] = h;
  else n.push(h);
  navFromTab = false; navSet(n);
  return back;
}
function navLabel(h) {
  const L = store.ledger;
  const [v, a, b] = norm(h).replace(/^#\/?/, '').split('/').map((x) => decodeURIComponent(x || ''));
  const names = { '': 'Accounts', bills: 'Scheduled', search: 'Search', reports: 'Reports', more: 'More', settings: 'Settings', categories: 'Categories', help: 'Help',
    import: 'Import', qif: 'Quicken import', pensions: 'Retirement', retire: 'Each year', allowances: 'Allowances', couple: 'Household', flow: 'Cash flow', funds: 'Inside your funds', oneoffs: 'One-off costs and money in', health: 'Check-up', payees: 'Payees', rules: 'Rules', look: 'To look at', docs: 'Documents', glance: 'At a glance', charges: 'Charges', spread: 'How spread out', refunds: 'Refunds', renewals: 'Renewals', trades: 'Import trades', sell: 'If you sold', history: 'History', deleted: 'Deleted', sale: 'Selling a property', bank: 'Bank import', backups: 'Backups', archives: 'Archives', securities: 'Prices', taxsummary: 'Tax summary', reconcile: 'Reconcile',
    review: 'Review', subscriptions: 'Regular payments', whatif: 'What if', sa: 'Self Assessment', property: 'Property', gifts: 'Inheritance tax', estate: 'Estate file', data: 'Data in and out', activity: 'Activity', filecheck: 'File check', setup: 'Set up', inbox: 'Inbox', year: 'Year', whatsnew: "What's new", target: 'Plan', odds: 'Will it last?', pay: 'Pay records', shares: 'Investments', security: 'Investment' };
  if (v === 'acct') return accountById(L, a)?.name || 'Account';
  if (v === 'cat') return a || 'Category';
  if (v === 'pension') return accountById(L, a)?.name || 'Pension';
  if (v === 'security') return L.securities.find((x) => x.id === a)?.name || 'Investment';
  if (v === 'archive') return 'Archive';
  if (v === 'help' && a) return 'Help';
  return names[v] ?? (v ? v[0].toUpperCase() + v.slice(1) : 'Accounts');
}
// Point the screen's back button at the previous screen, or add one if the screen has none.
function navDecorate(app) {
  const n = navGet(); if (n.length < 2) return;
  const prev = n[n.length - 2], label = esc(navLabel(prev));
  const main = $('main', app); if (!main) return;
  const backLink = $('a.back', main);
  if (backLink) { backLink.href = prev; backLink.textContent = '‹ ' + navLabel(prev); return; }
  // the six bottom tabs are starting points: no back link of their own
  if (TAB_VIEWS.has(viewOf(location.hash))) return;
  const head = $('header', main);
  const html = `<a href="${esc(prev)}" class="back nav-back">‹ ${label}</a>`;
  if (head) head.insertAdjacentHTML('beforebegin', `<div class="nav-back-row">${html}</div>`);
  else main.insertAdjacentHTML('afterbegin', `<div class="nav-back-row">${html}</div>`);
}

function tab(r, label, ic, on) { return `<a href="#/${r}" class="${on ? 'on' : ''}" ${on ? 'aria-current="page"' : ''}>${icon(ic)}<span>${label}</span></a>`; }

// Charts are drawn after the HTML is in place, from data stashed by the view.
let chartJobs = [];
function chart(fn) { const id = 'ch' + chartJobs.length; chartJobs.push([id, fn]); return `<div class="chart-host" id="${id}"></div>`; }
function mountCharts() {
  for (const [id, fn] of chartJobs) {
    const host = document.getElementById(id); if (!host) continue;
    fn(host);
    // describe the chart for screen readers from its legend and axis labels; the figures are also in the text around it
    const card = host.closest('section'); const title = card?.querySelector('h2')?.textContent || 'Chart';
    const legend = [...host.querySelectorAll('.legend span, .lg span, .legend i + span')].map((x) => x.textContent.trim()).filter(Boolean);
    host.setAttribute('role', 'img');
    host.setAttribute('aria-label', `${title} chart${legend.length ? ': ' + legend.join(', ') : ''}`);
    host.querySelectorAll('svg').forEach((svg) => svg.setAttribute('aria-hidden', 'true'));
  }
}

function statusPill() {
  const undo = store.canUndo() && Date.now() - store.lastChange < 8000;
  if (undo) { clearTimeout(statusPill._t); statusPill._t = setTimeout(() => { const u = document.querySelector('.undo-chip'); if (u) u.remove(); }, 8000 - (Date.now() - store.lastChange)); }
  const undoChip = undo ? '<button class="undo-chip" data-act="undo">Undo</button>' : '';
  if (store.status === 'offline' || store.offline) return `${undoChip}<div class="pill offline">Offline${store.pending.length ? ` · ${store.pending.length} change${store.pending.length === 1 ? '' : 's'} kept on this device` : ''}</div>`;
  if (store.status === 'saving') return `${undoChip}<div class="pill" role="status">Saving…</div>`;
  if (store.status === 'error') return `<div class="pill err" role="alert">Not saved: ${esc(store.error)} <button data-act="retry">Retry</button></div>`;
  return undoChip;
}

// Simple delegated actions: data-act="name" data-id="..."
const actions = {};
const standalone = () => window.matchMedia?.('(display-mode: standalone)').matches || navigator.standalone === true;
const isIOS = () => /iPhone|iPad|iPod/.test(navigator.userAgent) || (/Macintosh/.test(navigator.userAgent) && navigator.maxTouchPoints > 1);
function installRow() {
  if (standalone()) return '';
  const label = window.__installEvt ? (/(Windows|Macintosh|Linux)/.test(navigator.userAgent) && !isIOS() ? 'Install on this computer' : 'Install the app') : isIOS() ? 'Add to your Home Screen' : 'Install the app';
  return `<div class="group install-g"><a class="row install-row" href="#" data-act="installApp">${mi('down', 'g')}<span class="p"><b>${label}</b><small>Opens in its own window, without the browser around it</small></span><span class="chev">›</span></a></div>`;
}
actions.installApp = async () => {
  const e = window.__installEvt;
  if (e) { e.prompt(); const r = await e.userChoice.catch(() => null); if (r?.outcome === 'accepted') { window.__installEvt = null; toast('Installed'); render(); } return; }
  const steps = isIOS()
    ? '<ol><li>Open this page in <b>Safari</b>.</li><li>Tap the <b>Share</b> button (the square with an arrow).</li><li>Choose <b>Add to Home Screen</b>, then <b>Add</b>.</li></ol><p class="small">It then opens full screen from its own icon, and you stay signed in.</p>'
    : '<ol><li>Open this page in <b>Microsoft Edge</b> or <b>Google Chrome</b>.</li><li>In Edge: the <b>⋯</b> menu › <b>Apps</b> › <b>Install this site as an app</b>. In Chrome: the install icon at the right of the address bar, or <b>⋮</b> › <b>Cast, save and share</b> › <b>Install page as app</b>.</li></ol><p class="small">It then has its own window, a Start menu entry and a taskbar icon.</p>';
  modal(isIOS() ? 'Add to Home Screen' : 'Install the app', `<div class="form">${steps}</div>`);
};
window.addEventListener('mfs-installable', () => { if (location.hash.startsWith('#/more')) render(); });
const COLS = new Set(['review', 'year', 'whatif', 'gifts', 'property', 'more']);
const NATIVE = new Set(['A', 'BUTTON', 'INPUT', 'SELECT', 'TEXTAREA', 'FORM', 'LABEL']);
function bind(root) {
  $$('[data-act]', root).forEach((el) => {
    const ev = el.dataset.on || (el.tagName === 'FORM' ? 'submit' : el.tagName === 'SELECT' || el.type === 'checkbox' || el.type === 'file' ? 'change' : el.tagName === 'INPUT' ? 'input' : 'click');
    el.addEventListener(ev, (e) => {
      if (ev === 'submit' || el.tagName === 'A' || el.tagName === 'BUTTON') e.preventDefault();
      actions[el.dataset.act]?.(el, e);
    });
    // rows and other tappable elements: reachable and usable from the keyboard and screen readers
    if (ev === 'click' && !NATIVE.has(el.tagName)) {
      if (!el.hasAttribute('tabindex')) el.tabIndex = 0;
      if (!el.hasAttribute('role')) el.setAttribute('role', 'button');
      el.addEventListener('keydown', (e) => { if ((e.key === 'Enter' || e.key === ' ') && e.target === el) { e.preventDefault(); el.click(); } });
    }
  });
  // links written as href="#" with an action are buttons to assistive technology
  $$('a[href="#"][data-act]', root).forEach((a) => a.setAttribute('role', 'button'));
}
actions.retry = () => store.save();
actions.undo = () => { store.undo(); toast('Undone'); };

// ---------------------------------------------------------------- accounts
function initials(a) {
  const src = (a.institution || a.name).replace(/\b(the|plc|ltd|bank|building society|bs)\b/gi, '').trim() || a.name;
  const w = src.split(/\s+/).filter(Boolean);
  return ((w[0]?.[0] || '') + (w[1]?.[0] || w[0]?.[1] || '')).toUpperCase();
}
const masked = (n) => (n ? '•••• ' + String(n).replace(/\s/g, '').slice(-4) : '');
function daysUntil(iso) { return Math.round((Date.parse(iso) - Date.parse(todayISO())) / 86400000); }
function maturityChip(a, long = false) {
  if (!a.maturity) return '';
  const d = daysUntil(a.maturity);
  const soon = d >= 0 && d <= 60;
  const txt = d < 0 ? `Matured ${fmtDate(a.maturity)}` : d === 0 ? 'Matures today' : soon && !long ? `Matures in ${d} day${d === 1 ? '' : 's'}` : `Matures ${fmtDate(a.maturity)}`;
  return `<span class="chip ${soon || d < 0 ? 'soon' : ''}">${txt}</span>`;
}

// Totals by kind under net worth: cash to hand (current and savings accounts), ISAs and pensions
function heroTotals(open, baseBal) {
  const sum = (types) => { const list = open.filter((a) => types.includes(a.type)); return list.length ? list.reduce((t, a) => t + baseBal(a), 0) : null; };
  // shares outside ISAs and pensions (investment accounts); shares inside an ISA stay in the ISA figure
  const parts = [['Available cash', sum(['current', 'savings']), '#/'], ['ISAs', sum(['isa']), '#/'], ['Shares', sum(['investment']), '#/shares'], ['Pensions', sum(['pension']), '#/pensions']].filter(([, v]) => v !== null);
  if (!parts.length) return '';
  return `<div class="hero-totals${parts.length > 3 ? ' four' : ''}">${parts.map(([k, v, h]) => `<a href="${h}"${k === 'Pensions' || k === 'Shares' ? '' : ` data-act="jumpGroup" data-g="${k === 'ISAs' ? 'isa' : 'current'}"`}><span>${k}</span><b>${fmtWhole(v)}</b></a>`).join('')}</div>`;
}
actions.jumpGroup = (el, e) => { e?.preventDefault?.(); const g = document.querySelector(`[data-group=${el.dataset.g}]`) || document.querySelector(`[data-group=savings]`); if (g) g.scrollIntoView({ behavior: 'smooth', block: 'start' }); };

function accountsView() {
  const L = store.ledger;
  const today = todayISO();
  if (!L.accounts.length) {
    return `<header class="top"><h1>Accounts</h1></header>
      <div class="empty">
        <p>Add your first account, or bring in your existing workbook with one tab per account.</p>
        <a class="btn primary" href="#/setup">Guided set-up</a>
        <a class="btn" href="#/import">Import from Excel</a>
        <button data-act="newAccount">Add an account</button>
      </div>`;
  }
  const open = L.accounts.filter((a) => !a.closed);
  const baseBal = (a) => toBase(L, valueOf(L, a.id, today), currencyOf(L, a.id));
  const net = open.filter(inNetWorth).reduce((s, a) => s + baseBal(a), 0);
  const noRate = missingRates(L);
  const series = netWorthSeries(L, today);
  const yearAgo = series.length > 12 ? series[series.length - 13].value : null;
  const change = yearAgo !== null ? net - yearAgo : null;
  const due = dueSchedules(L, today, 0).filter((s) => !s.auto);
  const maturing = open.filter((a) => a.maturity && daysUntil(a.maturity) <= 60).sort((a, b) => a.maturity.localeCompare(b.maturity));
  // the person's own choices for this screen: favourites first, sections they've turned off
  const home = L.settings?.home || {};
  const hide = new Set(home.hide || []);
  const pins = (home.pins || []).map((id) => accountById(L, id)).filter((a) => a && !a.closed);
  const pinIds = new Set(pins.map((a) => a.id));
  const pinnedReports = (home.reports || []).map((id) => (L.reports || []).find((r) => r.id === id)).filter(Boolean);
  const groups = {};
  for (const a of open) if (!pinIds.has(a.id)) (groups[a.type] ||= []).push(a);
  const closed = L.accounts.filter((a) => a.closed);
  const spark = series.slice(-24).map((p) => p.value);
  const glance = homeMode() === 'glance' && api.glanceView;
  const modeSeg = `<div class="seg small home-mode" role="radiogroup" aria-label="Show"><button role="radio" aria-checked="${!!glance}" class="${glance ? 'on' : ''}" data-act="homeMode" data-v="glance">At a glance</button><button role="radio" aria-checked="${!glance}" class="${glance ? '' : 'on'}" data-act="homeMode" data-v="all">All accounts</button></div>`;
  const todo = hide.has('notices') ? '' : todoCard([
      ...notices.map((fn) => { try { return fn() || ''; } catch (e) { return ''; } }),
      noRate.length ? `<a class="notice" href="#/settings"><b>Set an exchange rate for ${noRate.join(', ')}</b><span>Settings</span></a>` : '',
      due.length ? `<a class="notice" href="#/bills"><b>${due.length} scheduled payment${due.length > 1 ? 's' : ''} due</b><span>Review</span></a>` : '',
      ...maturing.map((a) => `<a class="notice" href="#/acct/${a.id}"><b>${esc(a.name)}</b><span>${maturityChip(a)}</span></a>`),
    ].filter(Boolean));
  const pinsHtml = pins.length ? `<div class="group-head"><h2>Favourites</h2><span></span></div><ul class="list accts">${pins.map((a) => acctRow(a, today)).join('')}</ul>` : '';
  return `<header class="top"><h1>Accounts</h1><button class="icon" data-act="newAccount" aria-label="Add account">＋</button></header>
    ${modeSeg}
    <section class="hero">
      <div class="hero-label">Net worth today</div>
      <div class="hero-value">${heroMoney(net)}</div>
      ${change !== null ? `<div class="hero-sub">${change >= 0 ? '▲' : '▼'} ${fmt(Math.abs(change))} over 12 months</div>` : `<div class="hero-sub">${open.length} account${open.length > 1 ? 's' : ''}</div>`}
      ${spark.length > 2 && !hide.has('chart') ? chart((h) => sparkline(h, spark, { color: 'var(--brass)' })) : ''}
      ${heroTotals(open, baseBal)}
    </section>
    ${glance ? api.glanceView({ todo, pins: pinsHtml }) : `${todo}
    ${pinnedReports.length ? `<div class="home-reps">${pinnedReports.map((r) => `<button class="chip-btn" data-act="homeRep" data-id="${r.id}">${esc(r.name)}</button>`).join('')}</div>` : ''}
    ${pinsHtml}

    ${Object.keys(ACCOUNT_TYPES).filter((t) => groups[t]).map((t) => {
      const sub = groups[t].filter(inNetWorth).reduce((s, a) => s + baseBal(a), 0);
      if (t === 'pension') return api.pensionRow ? api.pensionRow(sub) : '';
      return `<div class="group-head" data-group="${t}"><h2>${ACCOUNT_TYPES[t]}</h2><span>${fmt(sub)}</span></div>
      <ul class="list accts">${groups[t].map((a) => acctRow(a, today)).join('')}</ul>`;
    }).join('')}
    ${closed.length && !hide.has('closed') ? `<details><summary>Closed accounts (${closed.length})</summary><ul class="list accts">${closed.map((a) => acctRow(a, today)).join('')}</ul></details>` : ''}`}
    <p class="center"><button class="link" data-act="homeEdit">Customise this screen</button></p>
    <button class="fab" data-act="newTxn" aria-label="New transaction">＋</button>`;
}
actions.homeRep = (el) => api.openReport?.(el.dataset.id);
actions.homeEdit = () => {
  const L = store.ledger, home = L.settings?.home || {}, hide = new Set(home.hide || []), pins = new Set(home.pins || []), reps = new Set(home.reports || []);
  const w = modal('Customise Accounts', `<form class="form">
    <fieldset class="basis"><legend>Show</legend>
      ${[['chart', 'Net worth chart'], ['notices', 'Reminders and alerts'], ['closed', 'Closed accounts']].map(([k, t]) => `<label class="check"><input type="checkbox" name="show_${k}" ${hide.has(k) ? '' : 'checked'}> ${t}</label>`).join('')}</fieldset>
    <fieldset class="basis"><legend>Favourite accounts, shown first</legend>
      ${L.accounts.filter((a) => !a.closed && a.type !== 'pension').map((a) => `<label class="check"><input type="checkbox" name="pin_${a.id}" ${pins.has(a.id) ? 'checked' : ''}> ${esc(a.name)}</label>`).join('')}</fieldset>
    ${(L.reports || []).length ? `<fieldset class="basis"><legend>Saved reports, as buttons at the top</legend>${L.reports.map((r) => `<label class="check"><input type="checkbox" name="rep_${r.id}" ${reps.has(r.id) ? 'checked' : ''}> ${esc(r.name)}</label>`).join('')}</fieldset>` : '<p class="hint">Save a report in Reports › Custom to pin it here.</p>'}
    <div class="buttons"><button class="primary">Save</button></div></form>`);
  const form = $('form', w);
  form.addEventListener('submit', (e) => {
    e.preventDefault();
    const next = {
      hide: ['chart', 'notices', 'closed'].filter((k) => !form['show_' + k].checked),
      pins: L.accounts.filter((a) => form['pin_' + a.id]?.checked).map((a) => a.id),
      reports: (L.reports || []).filter((r) => form['rep_' + r.id]?.checked).map((r) => r.id),
    };
    store.apply({ type: 'setSettings', settings: { home: next }, noUndo: true }); closeModal();
  });
}
function heroMoney(p) {
  const [whole, pence] = fmt(p).split('.');
  return `${esc(whole)}<span class="pence">.${pence}</span>`;
}
// How fresh each account's figures are: the latest entry or valuation. Statements come monthly for
// bank accounts and cards, less often for investments and pensions, and yearly for property.
const STALE_DAYS = { current: 35, credit: 35, savings: 35, cash: 35, loan: 45, property: 400 };
let lastCache = { key: null, map: null };
function lastUpdated(a, today) {
  const L = store.ledger, key = `${today}:${L.transactions.length}:${L.valuations.length}:${L.transactions[L.transactions.length - 1]?.id || ''}`;
  if (lastCache.key !== key || lastCache.L !== L) {
    const map = new Map(), put = (id, d) => { if (id && d <= today && (!map.has(id) || d > map.get(id))) map.set(id, d); };
    for (const t of L.transactions) { put(t.account, t.date); put(t.to, t.date); }
    for (const v of L.valuations) put(v.account, v.date);
    lastCache = { key, L, map };
  }
  return lastCache.map.get(a.id) || null;
}
function staleness(a, today) {
  if (a.closed || ['isa', 'pension', 'investment'].includes(a.type)) return null; // ISAs, pensions and investments: checked by hand, from prices
  const d = lastUpdated(a, today); if (!d) return null;
  const days = Math.round((Date.parse(today) - Date.parse(d)) / 86400000);
  const limit = STALE_DAYS[a.type] ?? 60;
  return days > limit ? { d, days } : null;
}
const ago = (days) => (days < 14 ? `${days} days` : days < 70 ? `${Math.round(days / 7)} weeks` : days < 730 ? `${Math.round(days / 30.4)} months` : `${Math.round(days / 365)} years`);
const staleChip = (a, today) => { const st = staleness(a, today); return st ? `<span class="chip stale" title="Last entry ${fmtDate(st.d)}">Updated ${ago(st.days)} ago</span>` : ''; };
notices.push(() => {
  const today = todayISO();
  const list = store.ledger.accounts.filter((a) => staleness(a, today));
  return list.length ? `<a class="notice" href="#/stale"><b>Bring ${list.length === 1 ? 'an account' : `${list.length} accounts`} up to date</b><span>${list.slice(0, 2).map((a) => esc(a.name)).join(', ')}${list.length > 2 ? '…' : ''}</span></a>` : '';
});
views.stale = () => {
  const today = todayISO();
  const list = store.ledger.accounts.map((a) => ({ a, st: staleness(a, today) })).filter((x) => x.st).sort((x, y) => y.st.days - x.st.days);
  return `<header><a href="#/" class="back">‹ Accounts</a></header><h1 class="pad">Accounts to update</h1>
    ${list.length ? `<p class="pad small">These have had no entries or valuations for longer than their statements usually take. Import a statement, or add a valuation.</p>
    <ul class="list">${list.map(({ a, st }) => `<li><a class="row acct" href="${a.type === 'pension' ? `#/pension/${a.id}` : `#/acct/${a.id}`}"><span class="p"><b>${esc(a.name)}</b><small>Last entry ${fmtDate(st.d)}, ${ago(st.days)} ago</small></span><span class="chev">›</span></a></li>`).join('')}</ul>
    <div class="pad"><a class="btn primary" href="#/bank">Import a statement</a></div>` : '<section class="card"><p class="small">✓ Every account is up to date.</p></section>'}`;
};

function acctRow(a, today) {
  const b = valueOf(store.ledger, a.id, today);
  const cur = currencyOf(store.ledger, a.id);
  const meta = [a.institution, masked(a.accountNumber)].filter(Boolean).map(esc).join(' · ');
  const dbYear = a.type === 'pension' && a.pension?.kind === 'db' ? [...store.ledger.valuations].filter((v) => v.account === a.id && v.pension).sort((x, y) => y.date.localeCompare(x.date))[0] : null;
  if (a.type === 'pension') return `<li><a href="#/pension/${a.id}" class="row acct">
    <span class="mono" aria-hidden="true">${esc(initials(a))}</span>
    <span class="p"><b>${esc(a.name)}</b>${meta || staleness(a, today) ? `<small>${meta}${staleChip(a, today)}</small>` : ''}</span>
    <span class="amt">${dbYear && !b ? `${fmt(dbYear.pension, cur)}<small class="per">a year</small>` : fmt(b, cur)}</span></a></li>`;
  return `<li><a href="#/acct/${a.id}" class="row acct">
    <span class="mono" aria-hidden="true">${esc(initials(a))}</span>
    <span class="p"><b>${esc(a.name)}</b>${meta || a.maturity || staleness(a, today) ? `<small>${meta}${a.maturity ? ' ' + maturityChip(a) : ''}${staleChip(a, today)}</small>` : ''}</span>
    <span class="amt ${b < 0 ? 'neg' : ''}">${fmt(b, cur)}</span></a></li>`;
}

// ---------------------------------------------------------------- register
function registerView(id) {
  const L = store.ledger;
  const a = accountById(L, id);
  const today = todayISO();
  const q = (sessionStorage.getItem('q:' + id) || '').toLowerCase();
  let rows = registerFor(L, id).reverse();
  for (const r of rows) { r.cur = currencyOf(L, id); r.acct = id; }
  if (q) rows = rows.filter((r) => [r.txn.payee, r.txn.memo, categoryName(L, r.txn.category), accountById(L, r.other)?.name, fmt(Math.abs(r.amount))].join(' ').toLowerCase().includes(q));
  const valued = isValued(L, a) || hasHoldings(L, id);
  const bal = valued ? valueOf(L, id, today) : balanceOf(L, id, today);
  const all = valued ? bal : balanceOf(L, id);
  const cur = currencyOf(L, id);
  return `<header><a href="#/" class="back">‹ Accounts</a><span class="hdr-acts">${accountActions.map((fn) => fn(a) || '').join('')}<button class="link" data-act="editAccount" data-id="${id}">Edit</button></span></header>
    <section class="reg-head card">
      <div class="reg-title"><span class="mono lg" aria-hidden="true">${esc(initials(a))}</span>
        <div><h1>${esc(a.name)}</h1><div class="sub">${esc(a.institution || ACCOUNT_TYPES[a.type])}${isTaxFree(a) ? ' · tax-free' : ''}</div></div></div>
      <div class="bal ${bal < 0 ? 'neg' : ''}">${fmt(bal, cur)}</div>
      ${cur !== BASE ? `<div class="sub">${rateOf(L, cur) ? `About ${fmt(toBase(L, bal, cur))}` : 'No exchange rate set'}</div>` : ''}
      ${all !== bal ? `<div class="sub">${fmt(all, cur)} including future-dated</div>` : ''}
      ${valued ? `<div class="sub">${hasHoldings(L, id) ? 'Value of holdings and cash' : 'Latest valuation plus money paid in since'}</div>` : ''}
      ${detailsList(a)}
    </section>
    ${accountPanels.map((fn) => fn(a) || '').join('')}
    ${quickEntry(a)}
    <div class="search-row"><input class="search" type="search" placeholder="Filter this account" value="${esc(q)}" data-act="search" data-id="${id}">
      <a class="btn" href="#/search" data-act="searchAccount" data-id="${id}">Advanced</a></div>
    ${registerGroups(id, rows, today, !!q)}
    <ul class="list reg"><li class="row opening"><span>Opening balance</span><span class="amt">${fmt(a.opening || 0, cur)}</span></li></ul>
    <button class="fab" data-act="newTxn" data-account="${id}" aria-label="New transaction">＋</button>`;
}
// Last 12 months always in full; older transactions folded into calendar years.
function registerGroups(id, rows, today, searching) {
  // (rows may be trimmed to the next 7 days of future entries below)
  if (!rows.length) return '<ul class="list reg"><li class="empty">No transactions</li></ul>';
  const d = new Date(Date.parse(today)); d.setUTCFullYear(d.getUTCFullYear() - 1); d.setUTCDate(d.getUTCDate() + 1);
  const cutoff = d.toISOString().slice(0, 10);
  // future-dated entries: all of them, or only the next 7 days
  const mode = store.ledger.settings?.regFuture || 'all';
  const week = new Date(Date.parse(today) + 7 * 86400000).toISOString().slice(0, 10);
  const future = rows.filter((r) => r.txn.date > today);
  const hidden = mode === 'week' && !searching ? future.filter((r) => r.txn.date > week).length : 0;
  if (hidden) rows = rows.filter((r) => r.txn.date <= week);
  const recent = rows.filter((r) => r.txn.date >= cutoff);
  const futureSeg = future.length ? `<div class="reg-future"><span class="small">Future entries</span><div class="seg small"><button class="${mode === 'week' ? 'on' : ''}" data-act="regFuture" data-v="week">Next 7 days</button><button class="${mode !== 'week' ? 'on' : ''}" data-act="regFuture" data-v="all">All</button></div></div>` : '';
  const years = new Map();
  for (const r of rows) if (r.txn.date < cutoff) { const y = r.txn.date.slice(0, 4); if (!years.has(y)) years.set(y, []); years.get(y).push(r); }
  const open = new Set(JSON.parse(sessionStorage.getItem('open:' + id) || '[]'));
  let html = futureSeg + (hidden ? `<p class="small pad reg-hidden">${hidden} later future entr${hidden === 1 ? 'y is' : 'ies are'} hidden. <button class="link" data-act="regFuture" data-v="all">Show all</button></p>` : '') + (recent.length ? `<div class="period-head"><h2>Last 12 months</h2><span>${recent.length} transaction${recent.length > 1 ? 's' : ''}</span></div>
    <ul class="list reg">${withMonths(recent, (r) => regRow(r, today))}</ul>` : '');
  for (const [y, list] of years) {
    const isOpen = searching || open.has(y);
    const inn = list.reduce((s, r) => s + (r.amount > 0 ? r.amount : 0), 0), out = list.reduce((s, r) => s + (r.amount < 0 ? -r.amount : 0), 0);
    const partial = list[0].txn.date.slice(0, 4) === cutoff.slice(0, 4) ? ` to ${fmtDate(list[0].txn.date).replace(/ \d{4}$/, '')}` : '';
    html += `<button class="year ${isOpen ? 'open' : ''}" data-act="toggleYear" data-id="${id}" data-y="${y}" aria-expanded="${isOpen}">
        <span class="pm" aria-hidden="true">${isOpen ? '−' : '+'}</span>
        <span class="p"><b>${y}${partial}</b><small>${list.length} transaction${list.length === 1 ? "" : "s"} · in ${compact(inn, currencyOf(store.ledger, id))} · out ${compact(out, currencyOf(store.ledger, id))}</small></span>
        <span class="a"><small>Year-end</small><b>${fmt(list[0].balance, currencyOf(store.ledger, id))}</b></span>
      </button>
      ${isOpen ? `<ul class="list reg yr">${withMonths(list, (r) => regRow(r, today))}</ul>` : ''}`;
  }
  return html;
}
actions.toggleYear = (el) => {
  const key = 'open:' + el.dataset.id;
  const open = new Set(JSON.parse(sessionStorage.getItem(key) || '[]'));
  open.has(el.dataset.y) ? open.delete(el.dataset.y) : open.add(el.dataset.y);
  sessionStorage.setItem(key, JSON.stringify([...open]));
  const top = el.getBoundingClientRect().top;
  render();
  const again = document.querySelector(`[data-act=toggleYear][data-y="${el.dataset.y}"]`);
  if (again) window.scrollBy(0, again.getBoundingClientRect().top - top);
};

// Fast entry for keyboards: a row at the top of the register (wide screens only).
function quickEntry(a) {
  if (window.innerWidth < 900 || isValued(store.ledger, a) || hasHoldings(store.ledger, a.id)) return '';
  const L = store.ledger;
  return `<form class="card quick" data-act="quickAdd" data-id="${a.id}" autocomplete="off">
    <input type="date" name="date" value="${sessionStorage.getItem('quickDate') || todayISO()}" aria-label="Date">
    <input name="payee" list="payees-q" placeholder="Payee" aria-label="Payee"><datalist id="payees-q">${L.payees.map((p) => `<option value="${esc(p.name)}">`).join('')}</datalist>
    <select name="category" aria-label="Category or transfer">${categoryOptions(null).replace('<option value="__new">＋ New category…</option>', '')}<optgroup label="Transfer">${L.accounts.filter((x) => !x.closed && x.id !== a.id).map((x) => `<option value="x:${x.id}">⇄ ${esc(x.name)}</option>`).join('')}</optgroup></select>
    <input name="out" inputmode="decimal" placeholder="Paid out" aria-label="Paid out">
    <input name="in" inputmode="decimal" placeholder="Paid in" aria-label="Paid in">
    <input name="memo" placeholder="Memo" aria-label="Memo">
    <button class="primary">Add</button>
    <p class="quick-hint">Tab between boxes, Enter to add. Shortcuts: N new transaction, / search, Esc close.</p>
  </form>`;
}
actions.quickAdd = (el) => {
  const f = el, id = el.dataset.id;
  const out = parseMoney(f.out.value), inn = parseMoney(f.in.value);
  if (!out && !inn) { f.out.focus(); return; }
  const amount = (inn ? Math.abs(inn) : 0) - (out ? Math.abs(out) : 0);
  const c = f.category.value;
  const t = { id: uid('t'), date: f.date.value || todayISO(), account: id, amount, payee: f.payee.value.trim(), category: null, memo: f.memo.value.trim(), to: null, cleared: false };
  if (c.startsWith('x:')) { const other = c.slice(2); if (amount < 0) t.to = other; else { t.account = other; t.to = id; t.amount = -amount; } }
  else t.category = c || null;
  sessionStorage.setItem('quickDate', t.date);
  focusQuick = true;
  store.apply({ type: 'upsertTxn', txn: t });
};
let focusQuick = false;
document.addEventListener('change', (e) => {
  const f = e.target.closest?.('form.quick');
  if (!f || e.target.name !== 'payee') return;
  const p = findPayee(store.ledger, e.target.value);
  if (!p) return;
  if (p.kind === 'transfer' && p.to) f.category.value = 'x:' + p.to; else if (p.category) f.category.value = p.category;
  if (!f.out.value && !f.in.value) {
    const box = p.kind === 'in' ? f.in : f.out;
    box.value = (p.amount / 100).toFixed(2);
    setTimeout(() => { if (document.activeElement === box) box.select(); }); // typing replaces the suggested amount
  }
});
document.addEventListener('keydown', (e) => {
  const tag = e.target.tagName, typing = ['INPUT', 'TEXTAREA', 'SELECT'].includes(tag);
  if (e.key === 'Escape') { if ($('.modal')) closeModal(); return; }
  if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') { const f = $('.modal form'); if (f) { e.preventDefault(); f.requestSubmit(); } return; }
  if (typing || e.ctrlKey || e.metaKey || e.altKey || $('.modal')) return;
  const [view, arg] = route();
  if (e.key === 'n' || e.key === 'N') { e.preventDefault(); openTxn(null, view === 'acct' ? arg : undefined); }
  else if (e.key === '/') { e.preventDefault(); const s2 = $('.search'); if (s2) s2.focus(); else location.hash = '#/search'; }
});

function detailsList(a) {
  const items = [
    a.accountNumber && ['Account no.', `<button class="reveal" data-act="reveal" data-full="${esc(a.accountNumber)}">${esc(masked(a.accountNumber))}</button>`],
    a.sortCode && ['Sort code', esc(a.sortCode)],
    a.rate && ['Rate', esc(a.rate)],
    a.maturity ? ['Matures', `${fmtDate(a.maturity)}${daysUntil(a.maturity) <= 60 ? ' ' + maturityChip(a) : ''}`]
      : ['savings', 'isa', 'investment'].includes(a.type) && ['Matures', `<button class="link" data-act="editAccount" data-id="${a.id}" data-focus="maturity">Add a maturity date</button>`],
    a.reference && ['Reference', esc(a.reference)],
  ].filter(Boolean);
  const notes = a.notes ? `<p class="notes">${esc(a.notes)}</p>` : '';
  if (!items.length && !notes) return '';
  // one line under the name (the maturity date always shows, as on Accounts); the full details open on tap
  const line = [a.accountNumber && esc(masked(a.accountNumber)), a.sortCode && esc(a.sortCode), a.rate && esc(a.rate)].filter(Boolean).join(' · ') || 'Details';
  return `${a.maturity ? `<div class="acct-mat">${maturityChip(a, true)}</div>` : ''}<details class="acct-details"><summary>${line}</summary><dl class="details">${items.map(([k, v]) => `<div><dt>${k}</dt><dd>${v}</dd></div>`).join('')}</dl>${notes}</details>`;
}
actions.reveal = (el) => { el.textContent = el.textContent.startsWith('•') ? el.dataset.full : '•••• ' + el.dataset.full.replace(/\s/g, '').slice(-4); };

// Month headings between rows in a register
actions.regFuture = (el) => store.apply({ type: 'setSettings', settings: { regFuture: el.dataset.v }, noUndo: true, noAudit: true });
function withMonths(rows, render) {
  let last = '';
  return rows.map((r) => {
    const m = (r.txn?.date || r.date || '').slice(0, 7);
    const head = m && m !== last ? `<li class="mhead" aria-hidden="false"><span>${monthLabel(m)}</span></li>` : '';
    last = m; return head + render(r);
  }).join('');
}
function regRow(r, today) {
  const L = store.ledger, t = r.txn;
  const label = r.other ? `${r.amount < 0 ? '→' : '←'} ${esc(accountById(L, r.other)?.name || '?')}${t.fxRate ? ` @ ${t.fxRate}` : ''}`
    : t.inv ? esc(api.invLabel ? api.invLabel(t) : '') : t.splits?.length ? `Split: ${t.splits.map((p) => esc(categoryName(L, p.category) || 'Uncategorised')).join(', ')}` : esc(categoryName(L, t.category));
  return `<li><a href="#" class="row txn ${t.date > today ? 'future' : ''}" data-act="editTxn" data-id="${t.id}">
    <span class="d">${fmtDate(t.date).replace(/ \d{4}$/, '')}${t.rec?.[r.acct] ? '<i class="recd" title="Reconciled">✓</i>' : ''}</span>
    <span class="p"><b>${esc(t.payee || (r.other ? 'Transfer' : '—'))}${t.attachments?.length ? ' <svg class="clip" viewBox="0 0 24 24" width="13" height="13" aria-label="Has attachments"><path d="M8 12.5 13.6 7a3 3 0 0 1 4.3 4.2l-7 7a5 5 0 0 1-7-7l7-7" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"/></svg>' : ''}</b><small>${label}${t.memo ? ' · ' + esc(t.memo) : ''}</small></span>
    <span class="a"><b class="${r.amount < 0 ? 'neg' : 'pos'}">${fmt(r.amount, r.cur)}</b><small>${fmt(r.balance, r.cur)}</small></span></a></li>`;
}
actions.search = (el) => {
  sessionStorage.setItem('q:' + el.dataset.id, el.value);
  clearTimeout(actions._st);
  actions._st = setTimeout(() => { render(); const s = $('.search'); s.focus(); s.setSelectionRange(s.value.length, s.value.length); }, 250);
};

// ---------------------------------------------------------------- modal helpers
function modal(title, inner, onMount) {
  closeModal();
  const wrap = document.createElement('div');
  wrap.className = 'modal';
  const opener = document.activeElement;
  wrap.innerHTML = `<div class="sheet" role="dialog" aria-modal="true" aria-label="${esc(title)}">
      <div class="sheet-head"><button class="link" data-close>Cancel</button><h3>${esc(title)}</h3><span></span></div>
      ${inner}</div>`;
  document.body.appendChild(wrap);
  document.body.classList.add('locked');
  wrap.addEventListener('click', (e) => { if (e.target === wrap || e.target.hasAttribute('data-close')) closeModal(); });
  wrap.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') { e.preventDefault(); closeModal(); return; }
    if (e.key !== 'Tab') return;
    // keep keyboard focus inside the sheet
    const f = $$('button, [href], input, select, textarea, [tabindex]:not([tabindex="-1"])', wrap).filter((x) => !x.disabled && x.offsetParent !== null);
    if (!f.length) return;
    if (e.shiftKey && document.activeElement === f[0]) { e.preventDefault(); f[f.length - 1].focus(); }
    else if (!e.shiftKey && document.activeElement === f[f.length - 1]) { e.preventDefault(); f[0].focus(); }
  });
  wrap._opener = opener;
  onMount?.(wrap);
  setTimeout(() => {
    if (wrap.contains(document.activeElement)) return;
    // on a phone, don't pop the keyboard up: move focus to the sheet for screen readers instead
    const fine = window.matchMedia?.('(pointer: fine)').matches;
    const first = fine && $('input:not([type=hidden]):not([type=checkbox]), select, textarea', $('.sheet', wrap));
    if (first) first.focus({ preventScroll: true }); else { const h = $('.sheet-head h3', wrap); if (h) { h.tabIndex = -1; h.focus({ preventScroll: true }); } }
  }, 30);
  return wrap;
}
function closeModal() { const m = $('.modal'); if (!m) return; const o = m._opener; m.remove(); document.body.classList.remove('locked'); if (o && document.contains(o)) o.focus?.({ preventScroll: true }); }

function accountOptions(selected, exclude) {
  return store.ledger.accounts.filter((a) => (!a.closed || a.id === selected) && a.id !== exclude)
    .map((a) => `<option value="${a.id}" ${a.id === selected ? 'selected' : ''}>${esc(a.name)}</option>`).join('');
}
function categoryOptions(selected) {
  return `<option value="">— None —</option>` + store.ledger.categories
    .map((c) => `<option value="${c.id}" ${c.id === selected ? 'selected' : ''}>${esc(c.name)}</option>`).join('') +
    `<option value="__new">＋ New category…</option>`;
}
function onNewCategory(sel) {
  sel.addEventListener('change', () => {
    if (sel.value !== '__new') return;
    const name = prompt('New category name (use “Group: Name” to group, e.g. “Bills: Electric”)');
    if (!name?.trim()) { sel.value = ''; return; }
    const exists = store.ledger.categories.find((c) => c.name.toLowerCase() === name.trim().toLowerCase());
    const cat = exists || { id: uid('c'), name: name.trim() };
    if (!exists) store.apply({ type: 'upsertCategory', category: cat });
    sel.innerHTML = categoryOptions(cat.id);
  });
}

// ---------------------------------------------------------------- transaction editor
// Shared by transactions and schedules. Transfers are stored once, on the paying account,
// with a negative amount and `to` set to the receiving account.
function txnForm(t, opts = {}) {
  const kind = t.to ? 'transfer' : t.amount > 0 ? 'in' : 'out';
  const accts = store.ledger.accounts.filter((a) => !a.closed);
  const defaultTo = t.to || accts.find((a) => a.id !== t.account)?.id;
  return `<form class="form" data-kind="${kind}">
    <div class="seg">
      ${['out', 'in', 'transfer'].map((k) => `<label><input type="radio" name="kind" value="${k}" ${k === kind ? 'checked' : ''}><span>${{ out: 'Payment', in: 'Deposit', transfer: 'Transfer' }[k]}</span></label>`).join('')}
    </div>
 <label class="big"><span class="cur-sym">${symbol(currencyOf(store.ledger, t.account))}</span><input name="amount" inputmode="decimal" autocomplete="off" placeholder="0.00" value="${esc(poundsInput(t.amount || null))}" required></label>
    <label><span class="lab-acct">${kind === 'transfer' ? 'From' : 'Account'}</span><select name="account">${accountOptions(t.account)}</select></label>
    <label class="only-transfer"><span>To</span><select name="to">${accountOptions(defaultTo)}</select></label>
    <div class="only-transfer fx">
      <div class="fx-head"><span>Currency conversion</span>
        <div class="seg small fx-mode"><button type="button" data-m="rate" class="${t.fxMode === 'amount' ? '' : 'on'}">Exchange rate</button><button type="button" data-m="amount" class="${t.fxMode === 'amount' ? 'on' : ''}">Amount received</button></div></div>
      <div class="fx-fields">
        <label class="fx-rate"><span class="fx-rate-lab">Rate</span><input name="fxRate" inputmode="decimal" autocomplete="off" value="${t.fxRate ?? ''}"></label>
        <label class="fx-amt"><span>Amount received <i class="fx-cur"></i></span><input name="toAmount" inputmode="decimal" autocomplete="off" value="${t.toAmount != null ? (t.toAmount / 100).toFixed(2) : ''}"></label>
      </div>
      <p class="hint fx-sum"></p>
    </div>
    <label><span>Payee</span><input name="payee" list="payees" autocomplete="off" value="${esc(t.payee)}" placeholder="${kind === 'transfer' ? 'Optional' : 'Who'}"></label>
    <datalist id="payees">${store.ledger.payees.map((p) => `<option value="${esc(p.name)}">`).join('')}</datalist>
    <label class="not-transfer cat-single"><span>Category <button type="button" class="link split-btn" data-split>${opts.schedule ? '' : 'Split'}</button></span><select name="category">${categoryOptions(t.category)}</select></label>
    ${opts.schedule ? '' : `<div class="not-transfer splits" hidden>
      <div class="splits-head"><span>Split between categories</span><button type="button" class="link" data-unsplit>Don't split</button></div>
      <div class="split-rows"></div>
      <div class="splits-foot"><button type="button" class="link" data-addsplit>＋ Add a line</button><span class="split-left"></span></div>
    </div>`}
    ${opts.schedule ? '' : `<label><span>Date</span><input type="date" name="date" value="${esc(t.date)}" required></label>`}
    <label><span>Memo</span><input name="memo" value="${esc(t.memo)}" autocomplete="off"></label>
    ${opts.schedule ? scheduleFields(opts.schedule) : `
      <div class="attach"><span class="attach-lab">Receipts and statements</span><ul class="attach-list"></ul>
        <div class="attach-btns"><label class="btn attach-add">Attach a photo or file<input type="file" accept="image/*,application/pdf" hidden></label>
        <label class="btn attach-add scan-add">Scan a receipt<input type="file" accept="image/*" capture="environment" hidden></label></div></div>
      <label class="check"><input type="checkbox" name="cleared" ${t.cleared ? 'checked' : ''}> Cleared (on statement)</label>
      ${opts.isNew ? `<label class="check"><input type="checkbox" name="repeat"> Repeat this</label>
        <div class="repeat-fields">${scheduleFields({ freq: 'monthly', auto: false })}</div>` : ''}`}
    <div class="buttons">
      ${opts.onDelete ? `<button type="button" class="danger" data-del>${opts.deleteLabel || 'Delete'}</button>` : ''}
      <button class="primary" type="submit">Save</button>
    </div>
  </form>`;
}
function scheduleFields(s) {
  return `<label><span>How often</span><select name="freq">${Object.entries(FREQUENCIES).map(([k, v]) => `<option value="${k}" ${k === s.freq ? 'selected' : ''}>${v}</option>`).join('')}</select></label>
    ${s.next !== undefined ? `<label><span>Next due</span><input type="date" name="next" value="${esc(s.next || todayISO())}" required></label>` : ''}
    <label><span>Ends</span><select name="endMode">
      <option value="never" ${!s.end && s.remaining == null ? 'selected' : ''}>Never</option>
      <option value="count" ${s.remaining != null ? 'selected' : ''}>After a number of payments</option>
      <option value="date" ${s.end && s.remaining == null ? 'selected' : ''}>On a date</option></select></label>
    <label class="end-count"><span>Number of payments${s.next !== undefined ? ' left, including the next one' : ', including the first'}</span><input name="count" inputmode="numeric" value="${s.remaining ?? ''}" placeholder="e.g. 12"></label>
    <label class="end-date"><span>Last payment on or before</span><input type="date" name="end" value="${esc(s.end || '')}"></label>
    <label class="check"><input type="checkbox" name="auto" ${s.auto ? 'checked' : ''}> Enter automatically when due (e.g. direct debits)</label>`;
}

function wireTxnForm(wrap, t, { onSave, onDelete, isNew }) {
  const form = $('form', wrap);
  const touched = new Set();
  const setKind = (k) => {
    form.dataset.kind = k;
    $('.lab-acct', form).textContent = k === 'transfer' ? 'From' : 'Account';
  };
  $$('input[name=kind]', form).forEach((r) => r.addEventListener('change', () => { setKind(r.value); syncCur(); }));
  // Currency symbol follows the account; transfers between currencies ask for the amount received.
  // Between currencies, enter either the rate (1 FROM = x TO) or the amount received; the other is worked out.
  const fx = $('.fx', form);
  let fxMode = t.fxMode === 'amount' ? 'amount' : 'rate';
  const fxCalc = () => {
    if (!fx || fx.style.display === 'none') return;
    const L = store.ledger, c1 = currencyOf(L, form.account.value), c2 = currencyOf(L, form.to.value);
    const amt = Math.abs(parseMoney(form.amount.value) || 0);
    if (fxMode === 'rate') {
      const r = parseFloat(form.fxRate.value);
      form.toAmount.value = amt && r > 0 ? ((amt * r) / 100).toFixed(2) : '';
    } else {
      const rec = Math.abs(parseMoney(form.toAmount.value) || 0);
      form.fxRate.value = amt && rec ? +(rec / amt).toFixed(6) : '';
    }
    const r = parseFloat(form.fxRate.value), rec = parseMoney(form.toAmount.value);
    $('.fx-sum', fx).textContent = amt && r > 0 && rec ? `${fmt(amt, c1)} at ${r} = ${fmt(rec, c2)}` : '';
  };
  const setFxMode = (m) => {
    fxMode = m;
    $$('.fx-mode button', fx).forEach((b) => b.classList.toggle('on', b.dataset.m === m));
    form.fxRate.readOnly = m !== 'rate'; form.toAmount.readOnly = m !== 'amount';
    form.fxRate.required = m === 'rate' && fx.style.display !== 'none'; form.toAmount.required = m === 'amount' && fx.style.display !== 'none';
    fx.dataset.mode = m;
  };
  const syncCur = () => {
    const L = store.ledger, c1 = currencyOf(L, form.account.value), c2 = form.to ? currencyOf(L, form.to.value) : c1;
    $('.cur-sym', form).textContent = symbol(c1);
    if (!fx) return;
    const show = form.dataset.kind === 'transfer' && c1 !== c2;
    fx.style.display = show ? '' : 'none';
    $('.fx-cur', fx).textContent = `(${c2})`;
    $('.fx-rate-lab', fx).textContent = `Rate (${c2} per 1 ${c1})`;
    // Suggest a rate from Settings when none is entered yet
    if (show && !form.fxRate.value && !form.toAmount.value) {
      const r1 = rateOf(L, c1), r2 = rateOf(L, c2);
      if (r1 && r2) form.fxRate.value = +(r1 / r2).toFixed(4);
    }
    setFxMode(fxMode);
    fxCalc();
  };
  if (fx) {
    $$('.fx-mode button', fx).forEach((b) => b.addEventListener('click', () => { setFxMode(b.dataset.m); fxCalc(); }));
    form.fxRate.addEventListener('input', fxCalc); form.toAmount.addEventListener('input', fxCalc); form.amount.addEventListener('input', fxCalc);
  }
  form.account.addEventListener('change', syncCur); form.to?.addEventListener('change', syncCur); syncCur();
  ['amount', 'category', 'to'].forEach((n) => form[n]?.addEventListener('input', () => touched.add(n)));
  form.payee.addEventListener('change', () => {
    const p = findPayee(store.ledger, form.payee.value);
    if (!p || !isNew) return;
    if (!touched.has('amount') && !form.amount.value) form.amount.value = (p.amount / 100).toFixed(2);
    const k = p.kind;
    $$('input[name=kind]', form).forEach((r) => { r.checked = r.value === k; });
    setKind(k);
    if (k === 'transfer' && p.to && !touched.has('to')) form.to.value = p.to;
    if (k !== 'transfer' && !touched.has('category')) form.category.value = p.category || '';
  });
  onNewCategory(form.category);
  // ---- attachments (kept in OneDrive › Apps › Finance › Attachments)
  let atts = [...(t.attachments || [])];
  const attBox = $('.attach', form);
  const drawAtts = () => {
    if (!attBox) return;
    $('.attach-list', attBox).innerHTML = atts.map((x, i) => `<li><button type="button" class="link" data-view="${i}">${esc(x.name)}</button><button type="button" class="sp-del" data-rm="${i}" aria-label="Remove ${esc(x.name)}">×</button></li>`).join('');
    $$('[data-view]', attBox).forEach((b) => b.addEventListener('click', () => viewAttachment(atts[+b.dataset.view])));
    $$('[data-rm]', attBox).forEach((b) => b.addEventListener('click', async () => {
      const x = atts[+b.dataset.rm];
      if (!confirm(`Remove ${x.name}? It's deleted from OneDrive.`)) return;
      atts.splice(+b.dataset.rm, 1); drawAtts();
      try { await store.storage.remove(x.path); } catch { /* already gone */ }
    }));
  };
  if (attBox) {
    drawAtts();
    // scan a receipt: read it on the device, fill in the shop, date and total, and attach the photo
    $('.scan-add input', attBox)?.addEventListener('change', async (e) => {
      const f = e.target.files[0]; if (!f) return;
      const lab = $('.attach-lab', attBox); lab.textContent = 'Reading the receipt…';
      try {
        const r = await api.readReceipt(f);
        if (r.shop && !form.payee.value) { form.payee.value = r.shop; form.payee.dispatchEvent(new Event('change', { bubbles: true })); }
        if (r.total && form.amount && !form.amount.value) form.amount.value = (r.total / 100).toFixed(2);
        if (r.date && form.date) form.date.value = r.date;
        lab.textContent = r.total ? `Read ${r.shop || 'receipt'}, ${fmt(r.total)}. Check before saving.` : "Couldn't find a total; enter it yourself.";
      } catch (err) { lab.textContent = "Couldn't read it: " + (err.message || err); }
      const safe = f.name.replace(/[\\/:*?"<>|#%]/g, '_') || 'receipt.jpg';
      const path = `Attachments/${t.id}/${Date.now()}-${safe}`;
      try { await store.storage.upload(path, f); atts.push({ name: 'Receipt ' + (form.date?.value || ''), path, type: f.type, size: f.size }); drawAtts(); } catch { /* keep the figures even if the upload fails */ }
      e.target.value = '';
    });
    $('input[type=file]', attBox).addEventListener('change', async (e) => {
      const f = e.target.files[0]; if (!f) return;
      if (f.size > 25 * 1024 * 1024) { alert('That file is over 25 MB.'); return; }
      const safe = f.name.replace(/[\\/:*?"<>|#%]/g, '_');
      const path = `Attachments/${t.id}/${Date.now()}-${safe}`;
      const lab = $('.attach-lab', attBox); lab.textContent = 'Uploading…';
      try { await store.storage.upload(path, f); atts.push({ name: f.name, path, type: f.type, size: f.size }); drawAtts(); }
      catch (err) { alert("Couldn't upload it: " + err.message); }
      lab.textContent = 'Receipts and statements'; e.target.value = '';
    });
  }
  // ---- splits
  const splitBox = $('.splits', form);
  const splitRow = (sp = {}) => {
    const row = document.createElement('div');
    row.className = 'split-row';
    row.innerHTML = `<select class="sp-cat" aria-label="Category">${categoryOptions(sp.category)}</select>
      <input class="sp-amt" inputmode="decimal" placeholder="0.00" aria-label="Amount" value="${sp.amount ? (Math.abs(sp.amount) / 100).toFixed(2) : ''}">
      <input class="sp-memo" placeholder="Note" aria-label="Note" value="${esc(sp.memo || '')}">
      <button type="button" class="sp-del" aria-label="Remove line">×</button>`;
    onNewCategory($('.sp-cat', row));
    $('.sp-amt', row).addEventListener('input', splitLeft);
    $('.sp-del', row).addEventListener('click', () => { row.remove(); splitLeft(); });
    $('.split-rows', splitBox).appendChild(row);
  };
  const splitTotal = () => $$('.sp-amt', form).reduce((s, i) => s + Math.abs(parseMoney(i.value) || 0), 0);
  function splitLeft() {
    if (!splitBox || splitBox.hidden) return;
    const left = Math.abs(parseMoney(form.amount.value) || 0) - splitTotal();
    $('.split-left', splitBox).textContent = left === 0 ? 'Fully allocated' : `${left > 0 ? 'Left to allocate' : 'Over by'} ${fmt(Math.abs(left), currencyOf(store.ledger, form.account.value))}`;
    $('.split-left', splitBox).className = 'split-left ' + (left === 0 ? 'ok' : 'warn');
  }
  const showSplits = (on) => {
    if (!splitBox) return;
    splitBox.hidden = !on; $('.cat-single', form).hidden = on;
    if (on && !$$('.split-row', form).length) {
      if (t.splits?.length) t.splits.forEach(splitRow);
      else { splitRow({ category: form.category.value || null, amount: parseMoney(form.amount.value) }); splitRow(); }
    }
    splitLeft();
  };
  if (splitBox) {
    $('[data-split]', form).addEventListener('click', () => showSplits(true));
    $('[data-unsplit]', form).addEventListener('click', () => { $('.split-rows', splitBox).innerHTML = ''; showSplits(false); });
    $('[data-addsplit]', form).addEventListener('click', () => { splitRow(); splitLeft(); });
    form.amount.addEventListener('input', splitLeft);
    if (t.splits?.length) showSplits(true);
  }
  if (form.endMode) {
    const syncEnd = () => { $('.end-count', form).hidden = form.endMode.value !== 'count'; $('.end-date', form).hidden = form.endMode.value !== 'date'; };
    form.endMode.addEventListener('change', syncEnd); syncEnd();
  }
  if (form.repeat) {
    const rf = $('.repeat-fields', form);
    const sync = () => rf.classList.toggle('show', form.repeat.checked);
    form.repeat.addEventListener('change', sync); sync();
  }
  $('[data-del]', form)?.addEventListener('click', onDelete);
  form.addEventListener('submit', (e) => {
    e.preventDefault();
    const kind = form.querySelector('input[name=kind]:checked').value;
    const amt = parseMoney(form.amount.value);
    if (!amt) { alert('Enter an amount'); return; }
    const abs = Math.abs(amt);
    if (kind === 'transfer' && form.to.value === form.account.value) { alert('Choose two different accounts'); return; }
    const rec = {
      ...t,
      account: form.account.value,
      amount: kind === 'in' ? abs : -abs,
      to: kind === 'transfer' ? form.to.value : null,
      payee: form.payee.value.trim(),
      category: kind === 'transfer' ? null : form.category.value || null,
      memo: form.memo.value.trim(),
    };
    if (form.date) rec.date = form.date.value;
    if (attBox) { if (atts.length) rec.attachments = atts; else delete rec.attachments; }
    delete rec.splits;
    if (splitBox && !splitBox.hidden && kind !== 'transfer') {
      const sign = kind === 'in' ? 1 : -1;
      const sp = $$('.split-row', form).map((r) => ({ category: $('.sp-cat', r).value || null, amount: sign * Math.abs(parseMoney($('.sp-amt', r).value) || 0), memo: $('.sp-memo', r).value.trim() })).filter((x) => x.amount);
      if (sp.some((x) => x.category === '__new')) { alert('Choose a category for each line'); return; }
      const tot = sp.reduce((a, x) => a + Math.abs(x.amount), 0);
      if (tot !== abs) { alert(`The lines add up to ${fmt(tot)}, but the amount is ${fmt(abs)}. Adjust a line so they match.`); return; }
      if (sp.length > 1) { rec.splits = sp; rec.category = null; } else if (sp.length === 1) rec.category = sp[0].category;
    }
    const L0 = store.ledger;
    if (kind === 'transfer' && currencyOf(L0, rec.account) !== currencyOf(L0, rec.to)) {
      fxCalc();
      rec.toAmount = Math.abs(parseMoney(form.toAmount.value) || 0);
      if (!rec.toAmount) { alert('Enter the exchange rate or the amount received'); return; }
      rec.fxRate = parseFloat(form.fxRate.value) || +(rec.toAmount / abs).toFixed(6);
      rec.fxMode = fxMode;
    } else { delete rec.toAmount; delete rec.fxRate; delete rec.fxMode; }
    if (form.cleared) rec.cleared = form.cleared.checked;
    let sched = null;
    if (form.freq) {
      const mode = form.endMode.value;
      const count = parseInt(form.count.value, 10);
      if (mode === 'count' && !(count > 0) && (!form.repeat || form.repeat.checked)) { alert('Enter how many payments there are'); return; }
      if (mode === 'date' && !form.end.value && (!form.repeat || form.repeat.checked)) { alert('Enter the end date'); return; }
      sched = {
        freq: form.freq.value, next: form.next?.value, auto: form.auto.checked,
        end: mode === 'date' ? form.end.value : null, remaining: mode === 'count' ? count : null,
        repeat: form.repeat ? form.repeat.checked : true,
      };
    }
    onSave(rec, sched);
    closeModal();
  });
  if (isNew) setTimeout(() => form.amount.focus(), 50);
}

actions.newTxn = (el) => openTxn(null, el.dataset.account);
actions.editTxn = (el) => openTxn(el.dataset.id);

function openTxn(id, accountId) {
  const L = store.ledger;
  const existing = id && L.transactions.find((t) => t.id === id);
  const firstAcct = L.accounts.find((a) => !a.closed);
  if (!existing && !firstAcct) { actions.newAccount(); return; }
  if (existing?.inv && api.openInvTxn) { api.openInvTxn(existing.id); return; }
  if (existing?.rec && Object.keys(existing.rec).length && !confirm('This transaction has been reconciled against a statement. Changing it may stop the account matching that statement. Carry on?')) return;
  const t = existing ? { ...existing } : { id: uid('t'), date: todayISO(), account: accountId || firstAcct.id, amount: null, payee: '', category: null, memo: '', to: null, cleared: false };
  const wrap = modal(existing ? 'Edit transaction' : 'New transaction', txnForm(t, { isNew: !existing, onDelete: !!existing }));
  wireTxnForm(wrap, t, {
    isNew: !existing,
    onSave: (rec, sched) => {
      const ops = [{ type: 'upsertTxn', txn: rec }];
      if (!existing && sched?.repeat && sched.remaining !== 1) {
        const day = +rec.date.slice(8, 10);
        const s = {
          id: uid('s'), template: { account: rec.account, amount: rec.amount, payee: rec.payee, category: rec.category, memo: rec.memo, to: rec.to },
          freq: sched.freq, anchor: day, next: addFrequency(rec.date, sched.freq, day), end: sched.end, auto: sched.auto,
          remaining: sched.remaining != null ? sched.remaining - 1 : null,
        };
        ops.push({ type: 'upsertSchedule', schedule: s });
      }
      store.apply(...ops);
      if (existing && rec.amount !== existing.amount && !rec.splits?.length) setTimeout(() => offerForward(existing, rec), 0);
    },
    onDelete: () => { if (confirm('Delete this transaction?')) { store.apply({ type: 'deleteTxn', id: t.id }); closeModal(); } },
  });
  for (const fn of txnHooks) { try { fn(wrap, t, existing); } catch { /* a hook's problem shouldn't stop editing */ } }
}

// After an amount changes: offer the new amount for later payments to the same payee,
// both transactions already entered with later dates and any schedule for that payee.
function offerForward(old, rec) {
  const L = store.ledger;
  const same = (t) => t.account === rec.account && (t.to || null) === (rec.to || null) && payeeKey(t.payee) === payeeKey(rec.payee);
  const later = L.transactions.filter((t) => t.id !== rec.id && same(t) && t.date > rec.date && t.amount === old.amount && !t.splits?.length && !(t.rec && Object.keys(t.rec).length));
  const scheds = L.schedules.filter((s) => s.next && !s.done && !s.template.calc && same(s.template) && s.template.amount !== rec.amount);
  if (!later.length && !scheds.length) return;
  const cur = currencyOf(L, rec.account);
  const what = [later.length && `${later.length} later transaction${later.length === 1 ? '' : 's'} (${fmtDate(later[0].date)}${later.length > 1 ? ' to ' + fmtDate(later[later.length - 1].date) : ''})`,
    ...scheds.map((s) => `the ${FREQUENCIES[s.freq].toLowerCase()} schedule, next due ${fmtDate(s.next)}`)].filter(Boolean);
  later.sort((a, b) => a.date.localeCompare(b.date));
  const wrap = modal('Change later ones too?', `<div class="form">
    <p>You changed <b>${esc(rec.payee || 'this payment')}</b> from ${fmt(Math.abs(old.amount), cur)} to <b>${fmt(Math.abs(rec.amount), cur)}</b>.</p>
    <p>Use ${fmt(Math.abs(rec.amount), cur)} for ${what.join(' and ')} as well?</p>
    <div class="buttons stack"><button class="primary" data-fw="all">Yes, this and later ones</button><button data-fw="one">No, just this one</button></div></div>`);
  $('[data-fw=one]', wrap).addEventListener('click', closeModal);
  $('[data-fw=all]', wrap).addEventListener('click', () => {
    const ops = [];
    if (later.length) ops.push({ type: 'bulkPatch', patches: later.map((t) => ({ id: t.id, amount: rec.amount })) });
    for (const s of scheds) ops.push({ type: 'upsertSchedule', schedule: { ...s, template: { ...s.template, amount: rec.amount } } });
    store.apply(...ops); closeModal(); toast('Later payments updated');
  });
}

function deleteAccountFlow(id) {
  const a = accountById(store.ledger, id);
  const back = a.type === 'pension' ? '#/pensions' : '#/';
  const l = store.ledger;
  const own = l.transactions.filter((t) => t.account === id && !t.to).length;
  const xfers = l.transactions.filter((t) => t.to && (t.account === id || t.to === id));
  const others = [...new Set(xfers.map((t) => (t.account === id ? t.to : t.account)))].map((x) => accountById(l, x)?.name).filter(Boolean);
  const sch = l.schedules.filter((s) => s.template.account === id || s.template.to === id).length;
  if (!own && !xfers.length && !sch) { if (confirm(`Delete ${a.name}?`)) { store.apply({ type: 'deleteAccount', id }); closeModal(); location.hash = back; } return; }
  closeModal();
  const w2 = modal(`Delete ${a.name}`, `<form class="form">
    <p>This removes the account and everything in it:</p>
    <ul class="small">${own ? `<li>${own} transaction${own === 1 ? '' : 's'}</li>` : ''}${sch ? `<li>${sch} scheduled payment${sch === 1 ? '' : 's'}</li>` : ''}
      ${xfers.length ? `<li><b>${xfers.length} transfer${xfers.length === 1 ? '' : 's'} with ${esc(others.join(', '))}.</b> These are removed from ${others.length === 1 ? 'that account' : 'those accounts'} too, so ${others.length === 1 ? 'its balance changes' : 'their balances change'}.</li>` : ''}</ul>
    <p class="small">If you only want to hide it and keep its history, tick “Closed” instead.</p>
    <label><span>Type DELETE to confirm</span><input name="confirm" autocomplete="off" autocapitalize="characters"></label>
    <div class="buttons"><button class="danger">Delete everything</button></div></form>`);
  const f2 = $('form', w2);
  f2.addEventListener('submit', (e) => {
    e.preventDefault();
    if (f2.confirm.value.trim().toUpperCase() !== 'DELETE') { f2.confirm.focus(); return; }
    store.apply({ type: 'deleteAccount', id, purge: true });
    closeModal(); location.hash = back; toast(`${a.name} deleted`);
  });
}
api.deleteAccount = deleteAccountFlow;

// ---------------------------------------------------------------- accounts editor
actions.newAccount = () => openAccount(null);
actions.editAccount = (el) => { openAccount(el.dataset.id); const f = el.dataset.focus && document.querySelector(`.form [name=${el.dataset.focus}]`); if (f) { f.scrollIntoView({ block: 'center' }); f.focus(); } };
function openAccount(id) {
  const a = (id && { ...accountById(store.ledger, id) }) || { id: uid('a'), name: '', type: 'current', opening: 0, closed: false };
  if (a.type === 'pension' && api.editPension) { api.editPension(a.id); return; }
  const tf = isTaxFree(a);
  const wrap = modal(id ? 'Edit account' : 'New account', `<form class="form">
    ${id ? '' : '<button type="button" class="pen-switch" data-pen>Adding a pension? <b>Use Pensions</b> to set up a pension pot or a final salary scheme ›</button><button type="button" class="pen-switch" data-shares>Adding shares you already hold? <b>Add shares</b>: the share, how many, and what you paid ›</button>'}
    <label><span>Name</span><input name="name" value="${esc(a.name)}" required autocomplete="off"></label>
    <label><span>Type</span><select name="type">${Object.entries(ACCOUNT_TYPES).filter(([k]) => k !== 'pension').map(([k, v]) => `<option value="${k}" ${k === a.type ? 'selected' : ''}>${v}</option>`).join('')}</select></label>
    <label><span>Provider</span><input name="institution" value="${esc(a.institution)}" placeholder="e.g. Nationwide" autocomplete="off"></label>
    <div class="two">
      <label><span>Account number</span><input name="accountNumber" value="${esc(a.accountNumber)}" inputmode="numeric" autocomplete="off"></label>
      <label><span>Sort code</span><input name="sortCode" value="${esc(a.sortCode)}" placeholder="00-00-00" inputmode="numeric" autocomplete="off"></label>
    </div>
    <div class="two">
      <label><span>Interest rate</span><input name="rate" value="${esc(a.rate)}" placeholder="e.g. 4.25% AER" autocomplete="off"></label>
      <label><span>Maturity date <small>(fixed term)</small></span><input type="date" name="maturity" value="${esc(a.maturity)}"></label>
    </div>
    <label><span>Reference / roll number</span><input name="reference" value="${esc(a.reference)}" autocomplete="off"></label>
    <label><span>Notes</span><textarea name="notes" rows="2">${esc(a.notes)}</textarea></label>
    <label><span>Opening balance £</span><input name="opening" inputmode="decimal" value="${((a.opening || 0) / 100).toFixed(2)}"></label>
    <p class="hint">Use a minus sign for money owed, such as a credit card balance.</p>
    ${api.ownerField ? api.ownerField(a) : ''}
    <label><span>Currency</span><select name="currency">${Object.entries(CURRENCIES).map(([k, v]) => `<option value="${k}" ${k === (a.currency || BASE) ? 'selected' : ''}>${k} · ${v}</option>`).join('')}</select></label>
    <label class="check"><input type="checkbox" name="taxFree" ${tf ? 'checked' : ''}> Tax-free (ISA, pension, Premium Bonds), so its interest and dividends are left out of tax reports</label>
    <label class="check"><input type="checkbox" name="inNW" ${a.excludeNW ? '' : 'checked'}> Count in net worth (untick for money you hold for someone else)</label>
    ${id ? `<label class="check"><input type="checkbox" name="closed" ${a.closed ? 'checked' : ''}> Account closed (hide it)</label>
      <p><button type="button" class="link" data-delrange>Delete this account's transactions between two dates…</button></p>` : ''}
    <div class="buttons">${id ? '<button type="button" class="danger" data-del>Delete</button>' : ''}<button class="primary">Save</button></div>
    ${id ? `<p class="hi-link"><a href="#/history/a~${id}" data-close>History of changes to this account</a></p>` : ''}
  </form>`);
  const form = $('form', wrap);
  $('[data-pen]', form)?.addEventListener('click', () => { closeModal(); api.newPension?.(); });
  $('[data-shares]', form)?.addEventListener('click', () => { closeModal(); setTimeout(() => api.addShares?.(), 200); });
  $('[data-delrange]', form)?.addEventListener('click', () => { closeModal(); setTimeout(() => api.deleteRange?.(id), 200); });
  let tfTouched = a.taxFree !== undefined;
  form.taxFree.addEventListener('change', () => { tfTouched = true; });
  form.type.addEventListener('change', () => { if (!tfTouched) form.taxFree.checked = ['isa', 'pension'].includes(form.type.value); });
  if (!id) setTimeout(() => form.name.focus(), 50);
  $('[data-del]', form)?.addEventListener('click', () => deleteAccountFlow(id));
  form.addEventListener('submit', (e) => {
    e.preventDefault();
    const v = (n) => form[n].value.trim();
    const cur = form.currency.value, oldCur = a.currency || BASE;
    if (id && cur !== oldCur && store.ledger.transactions.some((t) => t.account === id || t.to === id) && !confirm(`Change ${a.name} to ${cur}? Its amounts stay as they are (they aren't converted), so only do this if the account was set up in the wrong currency.`)) return;
    store.apply({ type: 'upsertAccount', account: {
      ...a, name: v('name'), type: form.type.value, opening: parseMoney(form.opening.value) || 0,
      institution: v('institution'), accountNumber: v('accountNumber'), sortCode: v('sortCode'), rate: v('rate'),
      maturity: form.maturity.value || '', reference: v('reference'), notes: v('notes'),
      taxFree: form.taxFree.checked, closed: form.closed ? form.closed.checked : false,
      currency: cur === BASE && !a.currency ? a.currency : cur, excludeNW: !form.inNW.checked,
      owner: api.ownerValue ? api.ownerValue(form, a) : a.owner,
    } });
    closeModal();
    if (!id) location.hash = '#/acct/' + a.id;
  });
}

// ---------------------------------------------------------------- scheduled
function billsView() {
  const L = store.ledger;
  const today = todayISO();
  const active = L.schedules.filter((s) => s.next && !s.done).sort((a, b) => a.next.localeCompare(b.next));
  const ended = L.schedules.filter((s) => !s.next || s.done);
  const item = (s) => {
    const t = s.template;
    const due = s.next && s.next <= today;
    const where = t.to ? `${esc(accountById(L, t.account)?.name)} → ${esc(accountById(L, t.to)?.name)}` : esc(accountById(L, t.account)?.name);
    const ends = s.remaining != null ? `${s.remaining} left` : s.end ? `until ${fmtDate(s.end)}` : 'no end date';
    return `<li class="sched ${due ? 'due' : ''}">
      <a href="#" class="row" data-act="editSchedule" data-id="${s.id}" aria-label="Change or delete ${esc(t.payee || 'transfer')}">
        <span class="p"><b>${esc(t.payee || (t.to ? 'Transfer' : '—'))}</b><small>${where}</small><small>${FREQUENCIES[s.freq]} · ${s.next ? ends : 'ended'}${s.auto ? ' · entered automatically' : ''}</small></span>
        <span class="a"><b class="${t.amount < 0 && !t.to || t.calc ? 'neg' : 'pos'}">${t.calc ? 'Interest' : fmt(t.to ? -t.amount : t.amount, currencyOf(L, t.account))}</b><small>${s.next ? (due ? 'Due ' : 'Next ') + fmtDate(s.next) : 'Ended'}</small></span>
        <span class="chev" aria-hidden="true">›</span>
      </a>
      ${due ? `<div class="sched-btns"><button data-act="skipSchedule" data-id="${s.id}">Skip</button><button class="primary" data-act="enterSchedule" data-id="${s.id}">Enter</button></div>` : ''}
    </li>`;
  };
  const mode = sessionStorage.getItem('billsMode') || 'list';
  const seg = `<div class="rtabs three-tabs"><button class="${mode === 'list' ? 'on' : ''}" data-act="billsMode" data-v="list">Payments</button><button class="${mode === 'upcoming' ? 'on' : ''}" data-act="billsMode" data-v="upcoming">Coming up</button><button class="${mode === 'cal' ? 'on' : ''}" data-act="billsMode" data-v="cal">Calendar</button></div>`;
  if (mode === 'cal' && api.billCalendar) return `<header class="top"><h1>Scheduled</h1><button class="icon" data-act="newSchedule" aria-label="New scheduled payment">＋</button></header>${seg}${api.billCalendar()}`;
  if (mode === 'upcoming' && api.upcomingView) return `<header class="top"><h1>Scheduled</h1><button class="icon" data-act="newSchedule" aria-label="New scheduled payment">＋</button></header>${seg}${api.upcomingView()}`;
  return `<header class="top"><h1>Scheduled</h1><button class="icon" data-act="newSchedule" aria-label="New scheduled payment">＋</button></header>
    ${seg}
    ${active.length ? `<div class="list-hint pad-row2"><span class="small">Each payment is listed once. Tap one to change it, or to delete it.</span><button class="link" data-act="calendarExport">Add to calendar</button></div><ul class="list">${active.map(item).join('')}</ul>` : `<div class="empty"><p>No scheduled payments. Add standing orders, direct debits and regular transfers here.</p><button class="primary" data-act="newSchedule">Add one</button></div>`}
    ${ended.length ? `<details><summary>Ended (${ended.length})</summary><ul class="list">${ended.map(item).join('')}</ul></details>` : ''}`;
}
actions.billsMode = (el) => { sessionStorage.setItem('billsMode', el.dataset.v); render(); };
actions.enterSchedule = (el) => {
  const s = store.ledger.schedules.find((x) => x.id === el.dataset.id);
  // Let the user check/adjust the amount before entering (bills vary).
  const t = scheduleTxn(s, s.next, store.ledger);
  const wrap = modal('Enter scheduled payment', txnForm(t, {}));
  wireTxnForm(wrap, t, {
    onSave: (rec) => store.apply({ type: 'enterSchedule', scheduleId: s.id, dueDate: s.next, txn: rec }),
  });
};
actions.skipSchedule = (el) => {
  const s = store.ledger.schedules.find((x) => x.id === el.dataset.id);
  if (confirm(`Skip the ${fmtDate(s.next)} payment?`)) store.apply({ type: 'enterSchedule', scheduleId: s.id, dueDate: s.next, skip: true });
};
actions.newSchedule = () => openSchedule(null);
actions.editSchedule = (el) => openSchedule(el.dataset.id);
function openSchedule(id, preset) {
  const L = store.ledger;
  const first = L.accounts.find((a) => !a.closed);
  if (!first) { actions.newAccount(); return; }
  const s = id ? JSON.parse(JSON.stringify(L.schedules.find((x) => x.id === id)))
    : preset ? { id: uid('s'), end: null, auto: false, ...JSON.parse(JSON.stringify(preset)) }
    : { id: uid('s'), template: { account: first.id, amount: null, payee: '', category: null, memo: '', to: null }, freq: 'monthly', next: todayISO(), end: null, auto: false };
  const t = { id: 'tmp', ...s.template };
  const wrap = modal(id ? 'Edit scheduled payment' : 'New scheduled payment', txnForm(t, { schedule: s, isNew: !id, onDelete: !!id, deleteLabel: 'Delete schedule' }));
  wireTxnForm(wrap, t, {
    isNew: !id,
    onSave: (rec, sched) => {
      const { id: _x, date: _d, cleared: _c, ...template } = rec;
      store.apply({ type: 'upsertSchedule', schedule: { ...s, template, freq: sched.freq, next: sched.next, anchor: +sched.next.slice(8, 10), end: sched.end, remaining: sched.remaining, auto: sched.auto, done: false } });
      setTimeout(runAutoEntries, 0);
    },
    onDelete: () => { if (confirm('Delete this scheduled payment? Transactions already entered stay.')) { store.apply({ type: 'deleteSchedule', id: s.id }); closeModal(); } },
  });
}

// ---------------------------------------------------------------- reports
function period(L, today) {
  const v = sessionStorage.getItem('period') || '12m';
  if (v.startsWith('ty:')) {
    const y = +v.slice(3); const [from, to] = taxYearRange(y);
    return { key: v, y, from, to: to > today ? today : to, label: `${taxYearLabel(y)} tax year` };
  }
  const d = new Date(Date.parse(today)); d.setUTCMonth(d.getUTCMonth() - 11); d.setUTCDate(1);
  return { key: '12m', y: taxYearOf(today), from: d.toISOString().slice(0, 10), to: today, label: 'Last 12 months' };
}
actions.period = (el) => { sessionStorage.setItem('period', el.value); if (el.value.startsWith('ty:')) sessionStorage.setItem('taxYear', el.value.slice(3)); render(); };
actions.nwRange = (el) => { sessionStorage.setItem('nwRange', el.dataset.v); render(); };
actions.allCats = () => { sessionStorage.setItem('allCats', '1'); render(); };
actions.taxBand = (el) => store.apply({ type: 'setSettings', settings: { taxBand: el.value } });

function reportsView() {
  const L = store.ledger;
  const tabs = [{ id: 'overview', label: 'Overview' }, ...reportTabs];
  let cur = sessionStorage.getItem('rtab') || 'overview';
  if (!tabs.some((t) => t.id === cur)) cur = 'overview';
  const seg = `<div class="rtabs rep-tabs" role="tablist">${tabs.map((t) => `<button role="tab" aria-selected="${t.id === cur}" class="${t.id === cur ? 'on' : ''}" data-act="rtab" data-v="${t.id}">${t.label}</button>`).join('')}</div>`;
  const body = cur === 'overview' ? overviewReport() : tabs.find((t) => t.id === cur).render();
  return `<header class="top"><h1>Reports</h1></header>${seg}${body}`;
}
actions.rtab = (el) => { sessionStorage.setItem('rtab', el.dataset.v); render(); };
function overviewReport() {
  const L = store.ledger;
  const today = todayISO();
  if (!L.transactions.length) return `<div class="empty"><p>Reports appear once you've added or imported some transactions.</p></div>`;
  const P = period(L, today);
  const years = taxYearsWithData(L, today);

  // Net worth
  const range = sessionStorage.getItem('nwRange') || '2y';
  let nw = netWorthSeries(L, today);
  if (range !== 'all') nw = nw.slice(-(range === '1y' ? 13 : range === '5y' ? 61 : 25));
  const nwPts = nw.map((p) => ({ label: monthLabel(p.month, nw.length > 13 ? true : false).replace(/ 20(\d\d)/, ' ’$1'), tip: `End of ${monthLabel(p.month)}`, value: p.value }));
  const first = nw[0]?.value ?? 0, lastV = nw[nw.length - 1]?.value ?? 0;

  // Cash flow
  const cf = cashflow(L, P.from, P.to);
  const tin = cf.reduce((s, r) => s + r.in, 0), tout = cf.reduce((s, r) => s + r.out, 0);
  const cfRows = cf.map((r) => ({ label: monthLabel(r.month, false), tip: monthLabel(r.month), a: r.in, b: r.out }));

  // Spending by category
  const cats = spendingByCategory(L, P.from, P.to);
  const showAll = sessionStorage.getItem('allCats') === '1';
  const top = showAll ? cats.slice() : cats.slice(0, 8);
  if (!showAll && cats.length > 8) top.push({ name: `Other (${cats.length - 8})`, value: cats.slice(8).reduce((s, c) => s + c.value, 0), other: true });
  const maxCat = Math.max(1, ...top.map((c) => c.value));

  return `<label class="period"><span class="sr">Period</span><select data-act="period">
      <option value="12m" ${P.key === '12m' ? 'selected' : ''}>Last 12 months</option>
      ${years.map((y) => `<option value="ty:${y}" ${P.key === 'ty:' + y ? 'selected' : ''}>${taxYearLabel(y)} tax year</option>`).join('')}
    </select></label>

    <section class="card report">
      <div class="report-head"><h2>Net worth</h2>
        <div class="seg small">${[['1y', '1Y'], ['2y', '2Y'], ['5y', '5Y'], ['all', 'All']].map(([k, l]) => `<button class="${range === k ? 'on' : ''}" data-act="nwRange" data-v="${k}">${l}</button>`).join('')}</div></div>
      <div class="stat-row"><div><span>Now</span><b>${fmtWhole(lastV)}</b></div><div><span>Change</span><b class="${lastV - first < 0 ? 'neg' : 'pos'}">${lastV - first >= 0 ? '+' : ''}${fmtWhole(lastV - first)}</b></div></div>
      ${chart((h) => lineChart(h, nwPts))}
    </section>

    <section class="card report">
      <div class="report-head"><h2>Money in and out</h2><span class="small">${esc(P.label)}</span></div>
      <div class="stat-row">
        <div><span><i class="key in"></i>In</span><b>${fmtWhole(tin)}</b></div>
        <div><span><i class="key out"></i>Out</span><b>${fmtWhole(tout)}</b></div>
        <div><span>Net</span><b class="${tin - tout < 0 ? 'neg' : 'pos'}">${tin - tout >= 0 ? '+' : ''}${fmtWhole(tin - tout)}</b></div>
      </div>
      ${chart((h) => pairedBars(h, cfRows, { names: ['In', 'Out'] }))}
      <p class="foot">Transfers between your own accounts aren't counted.</p>
    </section>

    <section class="card report">
      <div class="report-head"><h2>Spending by category</h2><span class="small">${esc(P.label)}</span></div>
      ${top.length ? `<ul class="hbars">${top.map((c) => `<li><a class="hb" ${c.other ? 'href="#" data-act="allCats"' : `href="#/cat/${encodeURIComponent(c.name)}"`}><span class="hb-name">${esc(c.name)} <i aria-hidden="true">›</i></span><span class="hb-val">${fmtWhole(c.value)}</span>
        <span class="hb-pct">${tout ? Math.round((c.value / tout) * 100) : 0}%</span>
        <span class="hb-track"><span class="hb-bar ${c.other ? 'other' : ''}" style="width:${Math.max(1.5, (c.value / maxCat) * 100).toFixed(1)}%"></span></span></a></li>`).join('')}</ul>` : '<p class="chart-empty">No spending in this period.</p>'}
      <p class="foot">Tap a category to see its sub-categories, month by month totals and every transaction. Categories are grouped by the part before a colon, so “Bills: Energy” counts under Bills.</p>
    </section>
`;
}

function meter(label, used, allowance, { unit = 'allowance' } = {}) {
  const pct = allowance > 0 ? Math.min(100, (used / allowance) * 100) : used > 0 ? 100 : 0;
  const over = used - allowance;
  const status = over > 0
    ? `<span class="status bad"><svg viewBox="0 0 16 16" width="14" height="14" aria-hidden="true"><path d="M8 1.5 15 14H1z" fill="currentColor"/><path d="M8 6v3.5M8 11.6v.1" stroke="var(--card)" stroke-width="1.6" stroke-linecap="round"/></svg>${fmt(over)} over</span>`
    : `<span class="status ok"><svg viewBox="0 0 16 16" width="14" height="14" aria-hidden="true"><circle cx="8" cy="8" r="7" fill="currentColor"/><path d="m4.8 8.2 2.1 2.1 4.3-4.6" stroke="var(--card)" stroke-width="1.7" fill="none" stroke-linecap="round"/></svg>${fmt(-over)} left</span>`;
  return `<div class="meter">
    <div class="meter-top"><span>${label}</span><b>${fmt(used)}</b></div>
    <div class="meter-track"><span class="meter-fill ${over > 0 ? 'over' : ''}" style="width:${pct.toFixed(1)}%"></span></div>
    <div class="meter-foot"><span>${unit} ${fmt(allowance)}</span>${status}</div>
  </div>`;
}

actions.taxStep = (el) => { if (el.dataset.y) { sessionStorage.setItem('taxYear', el.dataset.y); render(); } };
actions.taxYear = (el) => { sessionStorage.setItem('taxYear', el.value); render(); };
function taxCard(L, periodYear, today) {
  const years = taxYearsWithData(L, today);
  const chosen = +sessionStorage.getItem('taxYear');
  const y = years.includes(chosen) ? chosen : periodYear;
  const r = taxYearReport(L, y);
  const band = L.settings?.taxBand || 'basic';
  const psa = PSA[band];
  const divA = dividendAllowance(y);
  const current = y === taxYearOf(today);
  const taxable = r.accounts.filter((a) => !a.taxFree);
  const free = r.accounts.filter((a) => a.taxFree);
  const row = (a) => `<tr><td>${esc(a.account.name)}</td><td>${a.interest ? fmt(a.interest) : '—'}</td><td>${a.dividend ? fmt(a.dividend) : '—'}</td></tr>`;
  const noTags = !L.categories.some((c) => categoryTax(c));
  return `<section class="card report tax">
    <div class="report-head"><h2>Tax year</h2>
      <div class="ty-pick">
        <button class="step" data-act="taxStep" data-y="${years[years.indexOf(y) + 1] ?? ''}" ${years[years.indexOf(y) + 1] === undefined ? 'disabled' : ''} aria-label="Previous tax year">‹</button>
        <select data-act="taxYear" aria-label="Tax year">${years.map((x) => `<option value="${x}" ${x === y ? 'selected' : ''}>${taxYearLabel(x)}</option>`).join('')}</select>
        <button class="step" data-act="taxStep" data-y="${years[years.indexOf(y) - 1] ?? ''}" ${years.indexOf(y) <= 0 ? 'disabled' : ''} aria-label="Next tax year">›</button>
      </div>
      <span class="small">6 Apr ${y} to 5 Apr ${y + 1}${current ? ', so far' : ''}</span></div>
    <label class="taxband"><span>Your income tax band</span><select data-act="taxBand">
      ${[['basic', 'Basic rate'], ['higher', 'Higher rate'], ['additional', 'Additional rate']].map(([k, l]) => `<option value="${k}" ${k === band ? 'selected' : ''}>${l}</option>`).join('')}
    </select></label>
    <div class="meters">
      ${meter('Savings interest outside ISAs', r.interest, psa, { unit: 'Personal savings allowance' })}
      ${meter('Dividends outside ISAs', r.dividend, divA, { unit: 'Dividend allowance' })}
      ${meter('Paid into ISAs', r.isaSubs, ISA_ALLOWANCE, { unit: 'ISA allowance' })}
    </div>
    ${current ? '<p><a class="link" href="#/allowances">All this year\'s allowances, with what to do before 5 April ›</a></p>' : ''}
    ${taxable.length ? `<h3>Taxable accounts</h3><table class="tbl"><thead><tr><th>Account</th><th>Interest</th><th>Dividends</th></tr></thead><tbody>${taxable.map(row).join('')}
      <tr class="tot"><td>Total</td><td>${fmt(r.interest)}</td><td>${fmt(r.dividend)}</td></tr></tbody></table>` : ''}
    ${free.length ? `<h3>Tax-free accounts</h3><table class="tbl"><thead><tr><th>Account</th><th>Interest</th><th>Dividends</th></tr></thead><tbody>${free.map(row).join('')}</tbody></table>` : ''}
    ${r.isaByAccount.length ? `<h3>ISA subscriptions</h3><table class="tbl"><tbody>${r.isaByAccount.map((x) => `<tr><td>${esc(x.account?.name)}</td><td>${fmt(x.amount)}</td></tr>`).join('')}</tbody></table>` : ''}
    ${noTags ? `<p class="notice-inline">No categories are marked as interest or dividends yet. Name a category “Interest” or “Dividends”, or set it under More › Categories.</p>` : ''}
    <p class="foot">A guide, not tax advice. It uses the personal savings allowance (£1,000 basic, £500 higher, £0 additional) and the dividend allowance for ${taxYearLabel(y)}. It doesn't include the starting rate for savings or interest received outside this app. ISA transfers between ISAs aren't counted as subscriptions.</p>
  </section>`;
}

// ---------------------------------------------------------------- more
// More: status at a glance, then tools in short groups, each with an icon
const MORE_ICONS = {
  checkup: '<path d="M3 12h4l2-5 4 10 2-5h6"/>',
  payees: '<circle cx="9" cy="8" r="3.2"/><path d="M3.5 19a5.5 5.5 0 0 1 11 0"/><path d="M16 5.2a3 3 0 0 1 0 5.6M18 19a5 5 0 0 0-2.5-4.3"/>',
  tag: '<path d="M3.5 12.2V4.5a1 1 0 0 1 1-1h7.7L21 12.3 12.3 21z"/><circle cx="8" cy="8" r="1.4"/>',
  rules: '<path d="M4 20 15 9m2-5 1 2 2 1-2 1-1 2-1-2-2-1 2-1zM9 3v3M7.5 4.5h3"/>',
  invest: '<path d="M4 19V5m0 14h16"/><path d="m7 14 3-4 3 2 5-6"/>',
  archive: '<rect x="3.5" y="4" width="17" height="4" rx="1"/><path d="M5 8v11h14V8M10 12h4"/>',
  bank: '<path d="M3 9.5 12 4l9 5.5M5 10v8m4.7-8v8m4.6-8v8M19 10v8M3 20h18"/>',
  sheet: '<rect x="4" y="3.5" width="16" height="17" rx="2"/><path d="M4 9h16M4 14.5h16M10 9v11.5"/>',
  file: '<path d="M14 3.5H7a2 2 0 0 0-2 2v13a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8.5z"/><path d="M14 3.5v5h5"/>',
  down: '<path d="M12 4v11m-5-5 5 5 5-5M5 20h14"/>',
  pdf: '<path d="M14 3.5H7a2 2 0 0 0-2 2v13a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8.5z"/><path d="M14 3.5v5h5M9 13h6M9 16.5h4"/>',
  shield: '<path d="M12 3.5 5 6v5.5c0 4.2 3 7.6 7 9 4-1.4 7-4.8 7-9V6z"/><path d="m9 12 2 2 4-4"/>',
  sync: '<path d="M19.5 12a7.5 7.5 0 0 1-13.3 4.7M4.5 12A7.5 7.5 0 0 1 17.8 7.3"/><path d="M18 3.5v4h-4M6 20.5v-4h4"/>',
  lock: '<rect x="5" y="10.5" width="14" height="10" rx="2"/><path d="M8 10.5V8a4 4 0 0 1 8 0v2.5"/>',
  gear: '<circle cx="12" cy="12" r="3"/><path d="M12 2.8v2.4m0 13.6v2.4M2.8 12h2.4m13.6 0h2.4M5.5 5.5l1.7 1.7m9.6 9.6 1.7 1.7m0-13-1.7 1.7m-9.6 9.6-1.7 1.7"/>',
  help: '<circle cx="12" cy="12" r="8.5"/><path d="M9.6 9.5a2.5 2.5 0 1 1 3.4 2.3c-.6.3-1 .8-1 1.5v.5"/><circle cx="12" cy="17" r=".9" fill="currentColor"/>',
  plus: '<rect x="3.5" y="3.5" width="17" height="17" rx="4"/><path d="M12 8v8m-4-4h8"/>',
  review: '<rect x="4" y="5" width="16" height="15" rx="2"/><path d="M4 9.5h16M8.5 3v4m7-4v4M8 14l2.5 2.5L16 12"/>',
  repeat: '<path d="M17 3.5 20 6.5l-3 3"/><path d="M4 11.5V10a3.5 3.5 0 0 1 3.5-3.5H20M7 20.5 4 17.5l3-3"/><path d="M20 12.5V14a3.5 3.5 0 0 1-3.5 3.5H4"/>',
  whatif: '<path d="M4 18c3-8 6-8 8-4s5 4 8-4"/><circle cx="12" cy="14" r="1.2" fill="currentColor"/><path d="M4 4v16h16"/>',
  house: '<path d="M3.5 11 12 4l8.5 7"/><path d="M5.5 9.5V20h13V9.5M10 20v-5h4v5"/>',
  will: '<path d="M7 3.5h8l3 3V20.5H7z"/><path d="M10 10h5M10 13.5h5M10 17h3"/>',
  gift: '<rect x="4" y="9" width="16" height="11" rx="1.5"/><path d="M3.5 9h17M12 9v11M12 9c-1.5-3-5-3.5-5-1s3 1 5 1c2 0 5 1.5 5-1s-3.5-2-5 1"/>',
  receipt: '<path d="M6 3.5h12v17l-2-1.4-2 1.4-2-1.4-2 1.4-2-1.4-2 1.4z"/><path d="M9 8h6M9 11.5h6M9 15h4"/>',
  pension: '<path d="M12 3a6 6 0 0 1 6 6c0 4-6 8-6 8s-6-4-6-8a6 6 0 0 1 6-6Z"/><path d="M12 6.5v5m-2.5-2.5h5"/><path d="M5 21h14"/>',
};
const mi = (n, tone) => `<span class="mi ${tone}" aria-hidden="true"><svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">${MORE_ICONS[n]}</svg></span>`;
function moreView() {
  const L = store.ledger;
  const acct = ctx.auth?.account();
  const row = (href, icon, tone, label, extra = '', act = '') => `<li><a class="row mrow" href="${href}" ${act ? `data-act="${act}"` : ''}>${mi(icon, tone)}<span class="ml">${label}</span><span class="mx">${extra}<span class="chev">›</span></span></a></li>`;
  const group = (title, rows) => `<div class="group"><h2 class="more-h">${title}</h2><ul class="list mlist">${rows.join('')}</ul></div>`;
  const checks = api.healthCount ? api.healthCount() : 0;
  // lastBackupAt is the date of the newest backup; older ledgers only kept the month
  const lastBackup = L.settings?.lastBackupAt || null;
  const backupMonth = !lastBackup && L.settings?.lastBackup ? L.settings.lastBackup : null;
  const pending = store.pending?.length || 0;
  const sync = ctx.demo ? { t: 'Demo mode', s: 'nothing is saved', tone: 'n' }
    : store.status === 'error' ? { t: 'Not saved', s: 'tap to try again', tone: 'w', act: 'retry' }
    : store.offline || store.status === 'offline' ? { t: 'Offline', s: pending ? `${pending} change${pending === 1 ? '' : 's'} waiting` : 'on this device', tone: 'w' }
    : store.status === 'saving' ? { t: 'Saving…', s: 'to OneDrive', tone: 'g' } : { t: 'Saved', s: 'in your OneDrive', tone: 'g' };
  const tile = (x, href, act) => `<${href ? `a href="${href}"` : act ? `button type="button" data-act="${act}"` : 'div'} class="stile ${x.tone}"><b>${x.t}</b><small>${x.s}</small></${href ? 'a' : act ? 'button' : 'div'}>`;
  const daysAgo = (iso) => { const d = Math.round((Date.parse(todayISO()) - Date.parse(iso.slice(0, 10))) / 86400000); return d <= 0 ? 'today' : d === 1 ? 'yesterday' : d < 45 ? `${d} days ago` : fmtDate(iso); };
  const name = acct?.name || acct?.username || (ctx.demo ? 'Demo' : 'You');
  const initials = name.split(/[\s@.]+/).filter(Boolean).slice(0, 2).map((x) => x[0].toUpperCase()).join('') || 'MF';
  return `<header class="top"><h1>More</h1></header>
    <section class="card me"><span class="me-av">${esc(initials)}</span><span class="me-t"><b>${esc(name)}</b><small>${acct?.username ? esc(acct.username) : ctx.demo ? 'Sample data' : 'Signed in with Microsoft'}</small></span></section>
    <div class="stiles">
      ${tile(sync, null, sync.act)}
      ${tile({ t: checks ? `${checks} to check` : 'All clear', s: 'Check-up', tone: checks ? 'w' : 'g' }, '#/health')}
      ${tile(lastBackup ? { t: `Backed up ${fmtDate(lastBackup).replace(/ 20(\d\d)$/, ' ’$1')}`, s: daysAgo(lastBackup), tone: Date.parse(todayISO()) - Date.parse(lastBackup) < 8 * 86400000 ? 'g' : 'w' }
        : backupMonth ? { t: 'Backed up', s: backupMonth === todayISO().slice(0, 7) ? 'this month' : 'in ' + fmtDate(backupMonth + '-01').replace(/^\d+ /, ''), tone: backupMonth === todayISO().slice(0, 7) ? 'g' : 'w' }
          : { t: 'No backup yet', s: 'tap to make one', tone: 'w' }, '#/backups')}
      ${tile({ t: `Version ${esc(window.MFS_VERSION || '')}`, s: (window.MFS_BUILD || '').slice(0, 10) ? fmtDate((window.MFS_BUILD || '').slice(0, 10)) + ' · check' : 'check for update', tone: 'n' }, null, 'checkUpdate')}
    </div>
    ${installRow()}
    ${group('Everyday', [
      row('#/data', 'down', 'b', 'Data in and out', api.inboxCount?.() ? `<i class="count">${api.inboxCount()}</i>` : '<small>statements, Excel, Quicken</small>'),
      row('#/health', 'checkup', 'g', 'Check-up', checks ? `<i class="count">${checks}</i>` : ''),
      row('#', 'plus', 'g', 'Add an account', '', 'newAccount'),
      row('#/review', 'review', 'g', 'Monthly review'),
      row(`#/year/${todayISO().slice(5, 7) === '01' ? +todayISO().slice(0, 4) - 1 : todayISO().slice(0, 4)}`, 'review', 'g', 'Year in review'),
      row('#/subscriptions', 'repeat', 'g', 'Regular payments'),
      row('#/refunds', 'receipt', 'g', 'Refunds to come', (() => { try { const n = api.refundCount?.() || 0; return n ? `<small>${n}</small>` : ''; } catch { return ''; } })()),
      row('#/renewals', 'repeat', 'g', 'Renewals', (() => { try { const n = api.renewalCount?.() || 0; return n ? `<i class="count">${n}</i>` : '<small>insurance, broadband, fixed rates</small>'; } catch { return ''; } })()),
      row('#/whatif', 'whatif', 'g', 'What if…'),
    ])}
    ${group('Investments', [
      row('#/shares', 'invest', 'g', 'Investments', '<small>holdings, over time, prices</small>'),
      row('#/charges', 'receipt', 'g', 'What your charges cost'),
      row('#/spread', 'invest', 'g', 'How spread out you are'),
      row('#/property', 'house', 'g', 'Property'),
    ])}
    ${group('Retirement', [
      row('#/target', 'review', 'g', 'Income plan', '<small>and Will it last?</small>'),
      row('#/retire', 'review', 'g', 'Each year', '<small>review, tax check, report</small>'),
    ])}
    ${group('Tax', [
      row('#/allowances', 'receipt', 'g', 'Allowances this tax year', '<small>ISA, pension, gains, gifts</small>'),
      row(`#/sa/${taxYearOf(todayISO()) - 1}`, 'receipt', 'g', 'Self Assessment', `<small>${taxYearLabel(taxYearOf(todayISO()) - 1)}</small>`),
      row('#/gifts', 'gift', 'g', 'Inheritance tax and gifts'),
    ])}
    ${group('Records', [
      row('#/pay', 'receipt', 'g', 'Pay records', '<small>payslips, P60s, P11Ds</small>'),
      row('#/estate', 'will', 'g', 'Estate file'),
      row('#/docs', 'file', 'g', 'Documents', (L.settings?.docs || []).length ? `<small>${L.settings.docs.length}</small>` : '<small>policies, statements, will</small>'),
    ])}
    ${group('Set-up', [
      row('#/categories', 'tag', 'n', 'Categories', `<small>${L.categories.length}</small>`),
      row('#/payees', 'payees', 'n', 'Payees'),
      row('#/rules', 'rules', 'n', 'Rules for categorising', L.rules.length ? `<small>${L.rules.length}</small>` : ''),
      row('#/settings', 'gear', 'n', 'Settings', '<small>everyday first, then More settings</small>'),
      row('#/setup', 'plus', 'n', 'Guided set-up'),
    ])}
    ${group('Safety and help', [
      row('#/backups', 'shield', 'n', 'Backups', lastBackup ? `<small>${fmtDate(lastBackup)}</small>` : backupMonth ? `<small>${fmtDate(backupMonth + '-01').replace(/^\d+ /, '')}</small>` : ''),
      row('#/activity', 'review', 'n', 'Activity log'),
      row('#/archives', 'archive', 'n', 'Archives'),
      row('#', 'sync', 'n', 'Reload from OneDrive', '', 'reload'),
      row('#', 'lock', 'n', 'Privacy and your data', '', 'privacy'),
      row('#/help', 'help', 'n', 'Help'),
      row('#/whatsnew', 'file', 'n', "What's new", `<small>${esc(window.MFS_VERSION || '')}</small>`),
    ])}
    ${acct || ctx.switchUser ? `<div class="btn-row user-btns">${ctx.switchUser && !ctx.demo ? '<button class="wide" data-act="switchUser">Switch user</button>' : ''}${acct ? '<button class="wide signout" data-act="signOut">Sign out</button>' : ''}</div>` : ''}
    <p class="center small version">Version ${esc(window.MFS_VERSION || '')} · ${esc(window.MFS_BUILD ? fmtDate(window.MFS_BUILD.slice(0, 10)) + ', ' + window.MFS_BUILD.slice(11) : '')}</p>`;
}
views.data = () => {
  const row = (href, icon, tone, label, sub, act = '') => `<li><a class="row mrow" href="${href}" ${act ? `data-act="${act}"` : ''}>${mi(icon, tone)}<span class="ml">${label}<small class="msub">${sub}</small></span><span class="mx"><span class="chev">›</span></span></a></li>`;
  const n = api.inboxCount?.() || 0;
  return `<header><a href="#/more" class="back">‹ More</a><a class="link" href="#/help/bank-import">Help</a></header>
    <h1 class="pad">Data in and out</h1>
    <section class="card data-card"><h2>Bring data in</h2>
    <ul class="list mlist">
      ${row('#/inbox', 'down', 'b', `Statement Inbox${n ? ` <i class="count">${n}</i>` : ''}`, 'Statements you save to OneDrive › Apps › Finance › Inbox')}
      ${row('#/bank', 'bank', 'b', 'Bank statement', 'Choose a CSV, OFX, PDF, screenshot or scan, or paste text')}
      ${row('#/import', 'sheet', 'b', 'Excel workbook', 'A workbook with one tab per account')}
      ${row('#/qif', 'file', 'b', 'Quicken history', 'A QIF export from Quicken')}
    </ul></section>
    <section class="card data-card"><h2>Send data out</h2>
    <ul class="list mlist">
      ${row('#', 'down', 'b', 'Export to Excel', 'Every account on its own tab, saved to your OneDrive', 'export')}
      ${row('#', 'down', 'b', 'Export to Quicken', 'A QIF file of the accounts and dates you choose', 'exportQif')}
      ${row(`#/taxsummary/${api.chosenTaxYear ? api.chosenTaxYear() : ''}`, 'pdf', 'b', 'Tax-year summary', 'Printable, for your return or your accountant')}
    </ul></section>`;
};
views.whatsnew = () => {
  const card = (c) => `<section class="card wn${c.v === window.MFS_VERSION ? ' latest' : ''}"><div class="wn-head"><b>Version ${c.v}${c.v === window.MFS_VERSION ? ' <i class="chip">yours</i>' : ''}</b><span>${fmtDate(c.date)}</span></div><ul>${c.items.map((x) => `<li>${esc(x)}</li>`).join('')}</ul></section>`;
  const [latest, ...rest] = CHANGES;
  const months = [];
  for (const c of rest) { const k = c.date.slice(0, 7); const g = months.find((m) => m.k === k); if (g) g.list.push(c); else months.push({ k, list: [c] }); }
  return `<header><a href="#/more" class="back">‹ More</a></header>
  <h1 class="pad">What's new</h1>
  ${latest ? card(latest) : ''}
  ${months.map((m) => `<details class="card fold wn-month"><summary><span class="fold-t"><h2>${monthLabel(m.k)}</h2><small>${m.list.length} earlier version${m.list.length === 1 ? '' : 's'}, ${m.list[m.list.length - 1].v} to ${m.list[0].v}</small></span></summary><div class="fold-b">${m.list.map((c) => `<div class="wn-sub"><div class="wn-head"><b>Version ${c.v}</b><span>${fmtDate(c.date)}</span></div><ul>${c.items.map((x) => `<li>${esc(x)}</li>`).join('')}</ul></div>`).join('')}</div></details>`).join('')}
  <p class="foot pad">Each update adds one to the version number. Small fixes are included in the next version listed.</p>`;
};
// After an update, a one-off note on the Accounts screen
notices.push(() => {
  const v = window.MFS_VERSION; if (!v) return '';
  let seen = null; try { seen = localStorage.getItem('mfs-seen-version'); } catch { /* private mode */ }
  if (!seen) { try { localStorage.setItem('mfs-seen-version', v); } catch { /* */ } return ''; }
  if (seen === v) return '';
  return `<a class="notice" href="#/whatsnew" data-act="seenVersion"><b>Updated to version ${esc(v)}</b><span>What's new</span></a>`;
});
actions.seenVersion = () => { try { localStorage.setItem('mfs-seen-version', window.MFS_VERSION); } catch { /* */ } location.hash = '#/whatsnew'; };
// Tax figures: a reminder once a tax year starts that the app hasn't been checked against
notices.push(() => (taxYearOf(todayISO()) > TAX_CHECKED.lastYear
  ? `<a class="notice warn-notice" href="#/settings"><b>New tax year: UK tax figures were last checked at ${esc(TAX_CHECKED.label)}</b><span>Details</span></a>` : ''));
actions.privacy = () => modal('Privacy and your data', `<div class="form">
  <p>Your ledger is the file <i>ledger.json</i> in your OneDrive, in <i>Apps › ${esc(ctx.appFolderName)}</i>. Exports, backups and attachments go in the same folder. The app can't see any of your other OneDrive files, and nothing is stored anywhere else.</p>
  <p>To work offline, this device keeps an encrypted copy that only this app can read. Signing out deletes it. You can turn it off in Settings › This device.</p>
  <p>OneDrive keeps version history for the file, so an earlier copy can be restored from OneDrive.com if needed.</p></div>`);
actions.checkUpdate = async () => {
  toast('Checking…');
  sessionStorage.removeItem('mfs-reloaded');
  const v = await window.mfsCheckUpdate?.();
  if (!v) toast("Couldn't check. Are you online?");
  else if (v <= window.MFS_BUILD) toast(`You have the latest version, ${window.MFS_VERSION || ''}`);
};
actions.signOut = () => { if (confirm('Sign out? Your copy on this device and your lock are removed. Anyone else who uses the app here keeps theirs.')) (ctx.signOut ? ctx.signOut() : ctx.auth.signOut()); };
actions.switchUser = () => {
  const me = ctx.owner, others = (ctx.auth?.accounts?.() || []).filter((a) => a.homeAccountId !== me);
  const w = modal('Switch user', `<div class="form"><p class="small">Each person has their own accounts in their own OneDrive, and their own copy and lock on this device.</p>
    <ul class="list mlist">${others.map((a) => `<li><a class="row" href="#" data-uid="${esc(a.homeAccountId)}"><span class="p"><b>${esc(a.name || a.username)}</b><small>${esc(a.username || '')}</small></span><span>›</span></a></li>`).join('')}
    <li><a class="row" href="#" data-uid=""><span class="p"><b>Someone else</b><small>Sign in with another Microsoft account</small></span><span>›</span></a></li></ul></div>`);
  $$('[data-uid]', w).forEach((el) => el.addEventListener('click', (e) => {
    e.preventDefault();
    if (el.dataset.uid && ctx.auth.useAccount(el.dataset.uid)) { localStorage.setItem('mfs-owner', el.dataset.uid); location.hash = '#/'; location.reload(); }
    else ctx.switchUser();
  }));
};
actions.wipe = () => {
  const L = store.ledger;
  const wrap = modal('Delete all data', `<form class="form">
    <p>This removes all <b>${L.accounts.length}</b> accounts, <b>${L.transactions.length}</b> transactions, ${L.schedules.length} scheduled payments and ${L.categories.length} categories from the app, on every device.</p>
    <p class="small">OneDrive keeps earlier versions of <i>ledger.json</i>. If you need the data back, open OneDrive.com, go to Apps › ${esc(ctx.appFolderName)}, and choose Version history on that file.</p>
    <label><span>Type DELETE to confirm</span><input name="confirm" autocomplete="off" autocapitalize="characters"></label>
    <div class="buttons"><button type="button" data-close>Cancel</button><button class="primary danger-solid" disabled>Delete everything</button></div>
  </form>`);
  const form = $('form', wrap), btn = $('.danger-solid', form);
  form.confirm.addEventListener('input', () => { btn.disabled = form.confirm.value.trim().toUpperCase() !== 'DELETE'; });
  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    if (form.confirm.value.trim().toUpperCase() !== 'DELETE') return;
    closeModal();
    await store.apply({ type: 'wipe' });
    for (const k of Object.keys(sessionStorage)) if (/^(open:|q:)/.test(k)) sessionStorage.removeItem(k);
    toast('All data deleted');
    location.hash = '#/import';
  });
};
actions.reload = async () => {
  if (store.pending.length) { toast('Still saving, try again in a moment'); return; }
  await store.load(); runAutoEntries(); toast('Reloaded');
};

async function loadExcelJS() {
  if (window.ExcelJS) return window.ExcelJS;
  await new Promise((res, rej) => { const s = document.createElement('script'); s.src = 'vendor/exceljs.min.js'; s.onload = res; s.onerror = () => rej(new Error('Couldn’t load the Excel library')); document.head.appendChild(s); });
  return window.ExcelJS;
}

actions.export = async () => {
  toast('Building workbook…');
  try {
    const ExcelJS = await loadExcelJS();
    const wb = buildExport(ExcelJS, store.ledger, todayISO());
    const buf = await wb.xlsx.writeBuffer();
    const blob = new Blob([buf], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' });
    const name = 'Finances export.xlsx';
    const item = await store.storage.upload(name, blob);
    const wrap = modal('Exported', `<div class="form">
      <p>Saved <b>${name}</b> to OneDrive in <i>Apps › ${esc(ctx.appFolderName)}</i>. It's replaced each time you export.</p>
      ${item.webUrl ? `<a class="btn primary" href="${esc(item.webUrl)}" target="_blank" rel="noopener">Open in OneDrive</a>` : ''}
      <button class="btn" data-dl>Also save a copy to this device</button>
    </div>`);
    $('[data-dl]', wrap).addEventListener('click', () => {
      const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = name; a.click();
      setTimeout(() => URL.revokeObjectURL(a.href), 5000);
    });
  } catch (e) { alert('Export failed: ' + e.message); }
};

// ---------------------------------------------------------------- categories
function categoriesView() {
  const L = store.ledger;
  const counts = {};
  for (const t of L.transactions) if (t.category) counts[t.category] = (counts[t.category] || 0) + 1;
  return `<header><a href="#/more" class="back">‹ More</a><button class="icon" data-act="newCat" aria-label="New category">＋</button></header>
    <h1 class="pad">Categories</h1>
    <ul class="list">${L.categories.map((c) => `<li><a href="#" class="row" data-act="editCat" data-id="${c.id}"><span class="p"><b>${esc(c.name)}</b>${categoryTax(c) ? `<small>${TAX_TAGS[categoryTax(c)]}</small>` : ''}</span><span class="small">${counts[c.id] || 0}</span></a></li>`).join('') || '<li class="empty">None yet</li>'}</ul>`;
}
actions.newCat = () => { const n = prompt('Category name'); if (n?.trim()) store.apply({ type: 'upsertCategory', category: { id: uid('c'), name: n.trim() } }); };
actions.editCat = (el) => {
  const c = store.ledger.categories.find((x) => x.id === el.dataset.id);
  const tag = categoryTax(c) || '';
  const wrap = modal('Category', `<form class="form"><label><span>Name</span><input name="name" value="${esc(c.name)}"></label>
    <label><span>Counts in tax report as</span><select name="tax"><option value="">Nothing</option>${Object.entries(TAX_TAGS).map(([k, v]) => `<option value="${k}" ${k === tag ? 'selected' : ''}>${v}</option>`).join('')}</select></label>
    <p class="hint">Interest or dividends received in accounts that aren't tax-free are totalled per tax year in Reports.</p>
    <div class="buttons"><button type="button" class="danger" data-del>Delete</button><button type="button" data-merge>Merge into…</button><button class="primary">Save</button></div></form>`);
  const form = $('form', wrap);
  $('[data-merge]', form).addEventListener('click', () => { closeModal(); api.mergeCategory(c); });
  form.addEventListener('submit', (e) => { e.preventDefault(); store.apply({ type: 'upsertCategory', category: { ...c, name: form.name.value.trim() || c.name, tax: form.tax.value || null } }); closeModal(); });
  $('[data-del]', form).addEventListener('click', () => { if (confirm(`Delete “${c.name}”? Transactions using it become uncategorised.`)) { store.apply({ type: 'deleteCategory', id: c.id }); closeModal(); } });
};

// ---------------------------------------------------------------- import wizard
function importView() {
  const back = '<header><a href="#/more" class="back">‹ More</a></header><h1 class="pad">Import from Excel</h1>';
  if (!importState) {
    return `${back}<section class="card"><p>Choose your existing workbook (.xlsx). On iPhone or iPad, tap <b>Browse</b> and pick it from OneDrive. The file is read on this device and only the transactions you import are saved to the app's OneDrive folder.</p>
      <input type="file" accept=".xlsx,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" data-act="importFile"></section>`;
  }
  if (importState.step === 'pairs') return back + pairsStep();
  return back + `<p class="card small">Each tab becomes an account, and details above each table (provider, account number, maturity date) are picked up. Check them, and untick any tabs you don't want.</p>
    ${importState.sheets.map((s, i) => sheetCard(s, i)).join('')}
    <div class="buttons pad"><button data-act="importCancel">Cancel</button><button class="primary" data-act="importNext">Next: find transfers</button></div>`;
}
actions.importFile = async (el) => {
  const f = el.files[0];
  if (!f) return;
  toast('Reading workbook…');
  try {
    const ExcelJS = await loadExcelJS();
    const sheets = await readWorkbook(ExcelJS, await f.arrayBuffer());
    importState = {
      step: 'map',
      sheets: sheets.filter((s) => s.rows.length).map((s) => {
        const m = guessMapping(s.rows);
        const existing = store.ledger.accounts.find((a) => a.name.toLowerCase() === s.name.toLowerCase());
        const det = detectDetails(s.rows, m.headerRow);
        const found = Object.values(det.details).some(Boolean);
        return {
          name: s.name, rows: s.rows, map: m, existing: existing?.id || null,
          mode: existing ? 'details' : 'new', include: existing ? found : m.date >= 0,
          details: det.details, raw: det.raw,
          meta: { name: s.name, type: guessType(s.name + ' ' + (det.details.institution || '')), openingFromBalance: m.balance >= 0, opening: 0 },
        };
      }),
    };
    render();
  } catch (e) { alert('Couldn’t read that file: ' + e.message); }
};
function guessType(n) {
  if (/isa/i.test(n)) return 'isa';
  if (/sav/i.test(n)) return 'savings';
  if (/credit|card|amex|visa|mastercard/i.test(n)) return 'credit';
  if (/mortgage|loan/i.test(n)) return 'loan';
  if (/pension|sipp/i.test(n)) return 'pension';
  if (/invest|shares|stocks/i.test(n)) return 'investment';
  if (/cash|wallet/i.test(n)) return 'cash';
  return 'current';
}
const FIELDS = [['date', 'Date *'], ['payee', 'Payee / description'], ['amount', 'Amount (one column, +/-)'], ['out', 'Paid out'], ['in', 'Paid in'], ['balance', 'Balance'], ['category', 'Category'], ['memo', 'Memo / notes']];
function previewFor(s) {
  return buildAccountImport(s.rows, s.map, { ...s.meta, id: 'preview' }, (n) => n);
}
const DETAIL_FIELDS = [['institution', 'Provider'], ['accountNumber', 'Account number'], ['sortCode', 'Sort code'], ['rate', 'Interest rate'], ['maturity', 'Maturity date'], ['reference', 'Reference']];
function detailFields(s, i) {
  return `<div class="det-block">
    ${s.raw.length ? `<div class="raw"><span>Above the table:</span>${s.raw.slice(0, 6).map((l) => `<code>${esc(l)}</code>`).join('')}</div>` : ''}
    <div class="grid">${DETAIL_FIELDS.map(([f, l]) => `<label><span>${l}</span><input ${f === 'maturity' ? 'type="date"' : ''} data-act="mapDetail" data-i="${i}" data-f="${f}" value="${esc(s.details[f])}" autocomplete="off"></label>`).join('')}</div>
  </div>`;
}
function sheetCard(s, i) {
  const labels = headerLabels(s.rows, s.map.headerRow);
  const full = s.include && s.mode === 'new';
  const p = full ? previewFor(s) : null;
  const sel = (f) => `<select data-act="mapCol" data-i="${i}" data-f="${f}"><option value="-1">—</option>${labels.map((l, c) => `<option value="${c}" ${s.map[f] === c ? 'selected' : ''}>${esc(l)}</option>`).join('')}</select>`;
  const ex = s.existing && accountById(store.ledger, s.existing);
  return `<section class="card sheet-card ${s.include ? '' : 'off'}">
    <label class="check"><input type="checkbox" data-act="mapInclude" data-i="${i}" ${s.include ? 'checked' : ''}> <b>Tab “${esc(s.name)}”</b></label>
    ${ex && s.include ? `<label class="mode"><span>You already have “${esc(ex.name)}”</span><select data-act="mapMode" data-i="${i}">
        <option value="details" ${s.mode === 'details' ? 'selected' : ''}>Update its details only</option>
        <option value="new" ${s.mode === 'new' ? 'selected' : ''}>Import as a new account</option></select></label>` : ''}
    ${s.include ? detailFields(s, i) : ''}
    ${full ? `
    <div class="grid">
      <label><span>Account name</span><input data-act="mapMeta" data-i="${i}" data-f="name" value="${esc(s.meta.name)}"></label>
      <label><span>Type</span><select data-act="mapMeta" data-i="${i}" data-f="type">${Object.entries(ACCOUNT_TYPES).map(([k, v]) => `<option value="${k}" ${k === s.meta.type ? 'selected' : ''}>${v}</option>`).join('')}</select></label>
      <label><span>Header row</span><input type="number" min="1" data-act="mapHeader" data-i="${i}" value="${s.map.headerRow + 1}"></label>
      ${FIELDS.map(([f, l]) => `<label><span>${l}</span>${sel(f)}</label>`).join('')}
    </div>
    <label class="check"><input type="checkbox" data-act="mapFlip" data-i="${i}" ${s.map.flip ? 'checked' : ''}> Flip signs (if spending shows as positive)</label>
    ${s.map.balance >= 0 ? `<label class="check"><input type="checkbox" data-act="mapOpenBal" data-i="${i}" ${s.meta.openingFromBalance ? 'checked' : ''}> Work out the opening balance from the Balance column</label>` : ''}
    ${!(s.map.balance >= 0 && s.meta.openingFromBalance) ? `<label><span>Opening balance £</span><input inputmode="decimal" data-act="mapOpening" data-i="${i}" value="${(s.meta.opening / 100).toFixed(2)}"></label>` : ''}
    ${p ? previewHTML(p, i) : ''}` : ''}
  </section>`;
}
function previewHTML(p, i) {
  const chk = p.finalBalanceCheck;
  const ok = chk && chk.sheet === chk.calculated;
  const s = importState.sheets[i];
  const mm = p.mismatches;
  return `<div class="preview">
    <p><b>${p.transactions.length}</b> transaction${p.transactions.length === 1 ? "" : "s"}. Opening balance ${fmt(p.account.opening)}.${p.carried ? ` ${p.carried} row${p.carried > 1 ? 's' : ''} had no date, so the date from the row above was used.` : ''}${p.adjusted ? ` ${p.adjusted} balance adjustment${p.adjusted > 1 ? 's' : ''} added.` : ''}</p>
    ${chk ? `<p class="${ok ? 'ok' : 'warn'}">${ok ? '✓ Closing balance matches the sheet' : `Closing balance ${fmt(chk.calculated)} doesn't match the sheet's ${fmt(chk.sheet)}.`} </p>` : ''}
    ${mm.length ? `<div class="diag"><p><b>Where it goes wrong.</b> The running total first differs from the sheet's Balance column at <b>row ${mm[0].row}</b> (${fmtDate(mm[0].date)}${mm[0].payee ? ', ' + esc(mm[0].payee) : ''}): the sheet says ${fmt(mm[0].sheet)}, the app works out ${fmt(mm[0].calculated)}, a difference of ${fmt(mm[0].sheet - mm[0].calculated)}.</p>
      ${mm.length > 1 ? `<p>${mm.length} rows differ in all. Check that row in Excel for a missing amount, an amount in a different column, or a sign the wrong way round.</p>` : ''}</div>` : ''}
    ${p.skipped.length ? `<details class="diag"><summary>${p.skipped.length} row${p.skipped.length > 1 ? 's' : ''} skipped</summary><ul>${p.skipped.slice(0, 30).map((k) => `<li>Row ${k.row} (${k.why}): ${esc(k.text)}</li>`).join('')}</ul></details>` : ''}
    ${s.map.balance >= 0 && (mm.length || s.meta.reconcile) ? `<label class="check"><input type="checkbox" data-act="mapReconcile" data-i="${i}" ${s.meta.reconcile ? 'checked' : ''}> Add balance adjustments wherever the sheet's balance differs, so the account matches the sheet. Useful for investment growth or values entered without a transaction.</label>` : ''}
    <table>${p.transactions.slice(-4).map((t) => `<tr><td>${fmtDate(t.date)}</td><td>${esc(t.payee)}</td><td class="${t.amount < 0 ? 'neg' : 'pos'}">${fmt(t.amount)}</td></tr>`).join('')}</table>
  </div>`;
}
const sIdx = (el) => importState.sheets[+el.dataset.i];
actions.mapInclude = (el) => { sIdx(el).include = el.checked; render(); };
actions.mapReconcile = (el) => { sIdx(el).meta.reconcile = el.checked; render(); };
actions.mapMode = (el) => { sIdx(el).mode = el.value; render(); };
actions.mapDetail = (el) => { sIdx(el).details[el.dataset.f] = el.value.trim(); };
actions.mapCol = (el) => {
  const s = sIdx(el); s.map[el.dataset.f] = +el.value;
  if (el.dataset.f === 'amount' && +el.value >= 0) { s.map.out = -1; s.map.in = -1; }
  if ((el.dataset.f === 'out' || el.dataset.f === 'in') && +el.value >= 0) s.map.amount = -1;
  render();
};
actions.mapHeader = (el) => {
  const s = sIdx(el); const r = Math.max(0, (+el.value || 1) - 1);
  clearTimeout(actions._ht);
  actions._ht = setTimeout(() => {
    s.map = { ...guessMappingAt(s.rows, r), flip: s.map.flip };
    const det = detectDetails(s.rows, r); s.details = det.details; s.raw = det.raw;
    render();
  }, 600);
};
function guessMappingAt(rows, r) { const m = guessMapping([rows[r] || []]); return { ...m, headerRow: r }; }
actions.mapMeta = (el) => { sIdx(el).meta[el.dataset.f] = el.value; if (el.tagName === 'SELECT') render(); };
actions.mapFlip = (el) => { sIdx(el).map.flip = el.checked; render(); };
actions.mapOpenBal = (el) => { sIdx(el).meta.openingFromBalance = el.checked; render(); };
actions.mapOpening = (el) => { sIdx(el).meta.opening = parseMoney(el.value) || 0; clearTimeout(actions._ot); actions._ot = setTimeout(render, 800); };
actions.importCancel = () => { importState = null; location.hash = '#/more'; render(); };

actions.importNext = () => {
  const chosen = importState.sheets.filter((s) => s.include);
  if (!chosen.length) { alert('Tick at least one tab'); return; }
  const fresh = chosen.filter((s) => s.mode === 'new');
  for (const s of fresh) if (s.map.date < 0 || (s.map.amount < 0 && s.map.out < 0 && s.map.in < 0)) { alert(`Tab “${s.name}” needs a Date column and an amount column`); return; }
  const L = store.ledger;
  const detailOps = chosen.filter((s) => s.mode === 'details').map((s) => {
    const a = accountById(L, s.existing);
    const d = Object.fromEntries(Object.entries(s.details).filter(([, v]) => v));
    return { type: 'upsertAccount', account: { ...a, ...d } };
  });
  if (!fresh.length) {
    store.apply(...detailOps);
    importState = null; toast(`Updated details for ${detailOps.length} account${detailOps.length > 1 ? 's' : ''}`);
    location.hash = '#/'; return;
  }
  const newCats = [];
  const lookup = (name) => {
    const ex = L.categories.find((c) => c.name.toLowerCase() === name.toLowerCase()) || newCats.find((c) => c.name.toLowerCase() === name.toLowerCase());
    if (ex) return ex.id;
    const c = { id: uid('c'), name }; newCats.push(c); return c.id;
  };
  const accounts = [], txns = [];
  for (const s of fresh) {
    const r = buildAccountImport(s.rows, s.map, { ...s.meta, name: s.meta.name.trim() || s.name }, lookup);
    const d = Object.fromEntries(Object.entries(s.details).filter(([, v]) => v));
    accounts.push({ ...r.account, ...d }); txns.push(...r.transactions);
  }
  const pairs = findTransferPairs(txns).map((p) => ({ ...p, use: p.likely }));
  importState.step = 'pairs';
  importState.result = { accounts, categories: newCats, txns, pairs, detailOps };
  render();
  window.scrollTo(0, 0);
};
function pairsStep() {
  const { accounts, txns, pairs } = importState.result;
  const name = (id) => esc(accounts.find((a) => a.id === id)?.name);
  return `<section class="card"><p>Your tabs hold <b>${txns.length}</b> transactions across <b>${accounts.length}</b> accounts.</p>
    ${pairs.length ? `<p>These look like the two halves of the same transfer. Ticked ones are merged into a single transfer, so they're no longer counted twice. Untick any that aren't transfers.</p>` : '<p>No matching transfers found between the tabs.</p>'}</section>
    ${pairs.length ? `<div class="pad"><button class="link" data-act="pairsAll" data-v="1">Tick all</button> · <button class="link" data-act="pairsAll" data-v="0">Untick all</button></div>
    <ul class="list">${pairs.map((p, i) => `<li><label class="row pair"><input type="checkbox" data-act="pairUse" data-i="${i}" ${p.use ? 'checked' : ''}>
      <span class="p"><b>${name(p.out.account)} → ${name(p.in.account)}</b><small>${fmtDate(p.out.date)}${p.gap ? ` / ${fmtDate(p.in.date)}` : ''} · ${esc(p.out.payee)}${p.in.payee ? ' / ' + esc(p.in.payee) : ''}</small></span>
      <span class="a"><b>${fmt(-p.out.amount)}</b></span></label></li>`).join('')}</ul>` : ''}
    <div class="buttons pad"><button data-act="importBack">Back</button><button class="primary" data-act="importGo">Import</button></div>`;
}
actions.pairUse = (el) => { importState.result.pairs[+el.dataset.i].use = el.checked; };
actions.pairsAll = (el) => { importState.result.pairs.forEach((p) => { p.use = el.dataset.v === '1'; }); render(); };
actions.importBack = () => { importState.step = 'map'; render(); };
actions.importGo = () => {
  const { accounts, categories, pairs } = importState.result;
  let txns = importState.result.txns;
  for (const p of pairs) if (p.use) txns = mergePair(txns, p);
  const guessed = fillSimilar(store.ledger, txns);
  store.apply(...importState.result.detailOps, { type: 'importBatch', accounts, categories, transactions: txns });
  importState = null;
  toast(`Imported ${txns.length} transactions${guessed ? `; ${guessed} given a category from similar ones` : ''}`);
  location.hash = '#/';
};

// ---------------------------------------------------------------- Quicken (QIF) import
let qifState = null;
function qifPlanDefaults(parsed) {
  const L = store.ledger;
  const plan = {};
  for (const a of parsed.accounts) {
    const ex = L.accounts.find((x) => x.name.toLowerCase() === a.name.toLowerCase());
    const first = ex ? L.transactions.filter((t) => t.account === ex.id || t.to === ex.id).map((t) => t.date).sort()[0] : '';
    plan[a.name] = { target: ex ? ex.id : 'new', name: a.name, type: a.type || 'other', before: first || '' };
  }
  return plan;
}
function qifBuild() {
  const cats = [];
  const L = store.ledger;
  const lookup = (name) => {
    const ex = L.categories.find((c) => c.name.toLowerCase() === name.toLowerCase()) || cats.find((c) => c.name.toLowerCase() === name.toLowerCase());
    if (ex) return ex.id;
    const c = { id: uid('c'), name }; cats.push(c); return c.id;
  };
  const r = buildQifImport(qifState.parsed, qifState.plan, L, { uid, categoryLookup: lookup });
  return { ...r, categories: cats };
}
function qifView() {
  const back = '<header><a href="#/more" class="back">‹ More</a></header><h1 class="pad">Import Quicken history</h1>';
  if (!qifState) {
    return `${back}<section class="card">
      <p>In Quicken for Windows, choose <b>File › Export › QIF file</b>, pick <b>All accounts</b> (or one account), tick <b>Transactions</b> and <b>Account list</b>, and save the .qif file to OneDrive.</p>
      <p>Then choose it here. It's read on this device, and only the transactions you import are saved to the app's OneDrive folder.</p>
      <input type="file" accept=".qif,.QIF,text/plain" data-act="qifFile"></section>
      <p class="pad small">Bank, cash, credit card, asset and loan accounts come across in full, including splits and transfers. For investment accounts, purchases, sales, dividends (including reinvested ones), share transfers and the price history all come across.</p>`;
  }
  const dest = qifState.dest || 'merge';
  const destPick = `<section class="card"><h2>Where should it go?</h2>
      <label class="check"><input type="radio" name="qdest" value="merge" data-act="qifDest" ${dest === 'merge' ? 'checked' : ''}> <span><b>Merge into my accounts</b><br><span class="small">The history becomes part of your current accounts, balances and reports.</span></span></label>
      <label class="check"><input type="radio" name="qdest" value="archive" data-act="qifDest" ${dest === 'archive' ? 'checked' : ''}> <span><b>Save as a separate archive</b><br><span class="small">Kept apart in its own file in OneDrive, read-only and searchable, and not linked to your current accounts in any way.</span></span></label>
      ${dest === 'archive' ? `<label class="mode"><span>Archive name</span><input data-act="qifArchName" value="${esc(qifState.archName)}"></label>` : ''}
    </section>`;
  if (dest === 'archive') {
    const n = qifState.parsed.accounts.reduce((x, a) => x + a.txns.length, 0);
    return `${back}${destPick}
      <section class="card"><p><b>${qifState.parsed.accounts.length}</b> account${qifState.parsed.accounts.length === 1 ? '' : 's'} and <b>${n.toLocaleString('en-GB')}</b> entr${n === 1 ? 'y' : 'ies'} will go into the archive, exactly as they are in Quicken.</p>
      <ul class="small">${qifState.parsed.accounts.map((a) => `<li>${esc(a.name)} (${a.txns.length})</li>`).join('')}</ul></section>
      <section class="card"><label class="check"><input type="checkbox" data-act="qifDayFirst" ${qifState.parsed.dayFirst ? 'checked' : ''}> Dates are day/month (UK format)</label></section>
      <div class="buttons pad"><button data-act="qifCancel">Cancel</button><button class="primary" data-act="qifArchive">Create archive</button></div>`;
  }
  const r = qifBuild();
  const L = store.ledger;
  const sumFor = (name) => r.summary.find((x) => x.name === name);
  const cards = qifState.parsed.accounts.map((a, i) => {
    const p = qifState.plan[a.name];
    const sm = sumFor(a.name);
    const ex = p.target !== 'new' && p.target !== 'skip' ? accountById(L, p.target) : null;
    const dates = a.txns.map((t) => t.date).sort();
    const match = ex && sm ? sm.closing === (ex.opening || 0) : null;
    return `<section class="card sheet-card ${p.target === 'skip' ? 'off' : ''}">
      <div class="qif-head"><b>${esc(a.name)}</b><span class="small">${a.txns.length} entries · ${fmtDate(dates[0])} to ${fmtDate(dates[dates.length - 1])}</span></div>
      <label class="mode"><span>Import into</span><select data-act="qifTarget" data-i="${i}">
        <option value="new" ${p.target === 'new' ? 'selected' : ''}>A new account</option>
        ${L.accounts.map((x) => `<option value="${x.id}" ${p.target === x.id ? 'selected' : ''}>${esc(x.name)}</option>`).join('')}
        <option value="skip" ${p.target === 'skip' ? 'selected' : ''}>Don't import</option></select></label>
      ${p.target === 'new' ? `<div class="grid">
        <label><span>Account name</span><input data-act="qifName" data-i="${i}" value="${esc(p.name)}"></label>
        <label><span>Type</span><select data-act="qifType" data-i="${i}">${Object.entries(ACCOUNT_TYPES).map(([k, v]) => `<option value="${k}" ${k === p.type ? 'selected' : ''}>${v}</option>`).join('')}</select></label></div>` : ''}
      ${p.target !== 'skip' ? `<label class="mode"><span>Only import transactions before</span><input type="date" data-act="qifBefore" data-i="${i}" value="${esc(p.before)}"></label>
        <p class="hint">${ex ? 'Set to the first date already in this account, so nothing is imported twice.' : 'Leave blank to import everything.'}</p>` : ''}
      ${sm ? `<div class="preview"><p><b>${sm.count}</b> transaction${sm.count === 1 ? "" : "s"}. Opening balance ${fmt(sm.opening)}. Balance ${p.before ? 'on ' + fmtDate(p.before) : 'at the end'}: <b>${fmt(sm.closing)}</b>.${sm.skippedInv ? ` ${sm.skippedInv} share purchases, sales or other investment entries left out.` : ''}</p>
        ${ex ? `<p class="${match ? 'ok' : 'warn'}">${match ? `✓ Joins up with “${esc(ex.name)}”, whose opening balance is ${fmt(ex.opening || 0)}` : `“${esc(ex.name)}” currently opens at ${fmt(ex.opening || 0)}, so the history doesn't join up exactly (difference ${fmt((ex.opening || 0) - sm.closing)}). Its opening balance will become ${fmt(sm.opening)} and a balance adjustment will cover the difference.`}</p>` : ''}</div>` : ''}
    </section>`;
  }).join('');
  return `${back}${destPick}
    <section class="card"><label class="check"><input type="checkbox" data-act="qifDayFirst" ${qifState.parsed.dayFirst ? 'checked' : ''}> Dates are day/month (UK format)</label>
    ${qifState.parsed.warnings.length ? `<p class="warn">${qifState.parsed.warnings.length} entries couldn't be read and were left out.</p>` : ''}</section>
    ${cards}
    <div class="buttons pad"><button data-act="qifCancel">Cancel</button><button class="primary" data-act="qifGo">Import ${r.transactions.length} transactions</button></div>`;
}
async function decodeFile(f) {
  const buf = await f.arrayBuffer();
  try { return new TextDecoder('utf-8', { fatal: true }).decode(buf); } catch { return new TextDecoder('windows-1252').decode(buf); }
}
actions.qifFile = async (el) => {
  const f = el.files[0]; if (!f) return;
  const text = await decodeFile(f);
  const parsed = parseQIF(text, { defaultName: f.name.replace(/\.qif$/i, '') });
  if (!parsed.accounts.length) { alert('No transactions found in that file. Check it is a QIF export.'); return; }
  qifState = { text, name: f.name, parsed, plan: qifPlanDefaults(parsed), dest: 'merge', archName: f.name.replace(/\.qif$/i, '') };
  render();
};
const qa = (el) => qifState.plan[qifState.parsed.accounts[+el.dataset.i].name];
actions.qifTarget = (el) => {
  const p = qa(el); p.target = el.value;
  const ex = accountById(store.ledger, el.value);
  if (ex) p.before = store.ledger.transactions.filter((t) => t.account === ex.id || t.to === ex.id).map((t) => t.date).sort()[0] || '';
  else if (el.value === 'new') p.before = '';
  render();
};
actions.qifName = (el) => { qa(el).name = el.value; };
actions.qifType = (el) => { qa(el).type = el.value; };
actions.qifBefore = (el) => { qa(el).before = el.value; clearTimeout(actions._qb); actions._qb = setTimeout(render, 500); };
actions.qifDayFirst = (el) => {
  const parsed = parseQIF(qifState.text, { dayFirst: el.checked, defaultName: qifState.name.replace(/\.qif$/i, '') });
  qifState = { ...qifState, parsed, plan: { ...qifPlanDefaults(parsed), ...qifState.plan } };
  render();
};
actions.qifDest = (el) => { qifState.dest = el.value; render(); };
actions.qifArchName = (el) => { qifState.archName = el.value; };
actions.qifArchive = async () => {
  const name = (qifState.archName || '').trim() || 'Quicken archive';
  const file = name.replace(/[\\/:*?"<>|#%]/g, ' ').replace(/\s+/g, ' ').trim() + '.json';
  const A = emptyLedger();
  const plan = Object.fromEntries(qifState.parsed.accounts.map((a) => [a.name, { target: 'new', name: a.name, type: a.type || 'other', before: '' }]));
  const cats = [];
  const lookup = (n) => { let c = cats.find((x) => x.name.toLowerCase() === n.toLowerCase()); if (!c) { c = { id: uid('c'), name: n }; cats.push(c); } return c.id; };
  const r = buildQifImport(qifState.parsed, plan, A, { uid, categoryLookup: lookup });
  applyOp(A, { type: 'importBatch', accounts: r.newAccounts, categories: cats, transactions: r.transactions });
  for (const sec of r.securities) applyOp(A, { type: 'upsertSecurity', security: sec });
  if (r.prices.length) applyOp(A, { type: 'setPrices', prices: r.prices });
  A.settings = { archive: { name, created: todayISO(), source: qifState.name } };
  try {
    const existing = await store.storage.list('Archives');
    if (existing.some((x) => x.name === file) && !confirm(`An archive called “${name}” already exists. Replace it?`)) return;
    toast('Saving archive…');
    await store.storage.upload(`Archives/${file}`, new Blob([JSON.stringify(A)], { type: 'application/json' }));
    api.archiveSaved?.(file);
    qifState = null;
    toast(`Archive saved: ${r.transactions.length} transaction${r.transactions.length === 1 ? '' : 's'}`);
    location.hash = '#/archive/' + encodeURIComponent(file);
  } catch (e) { alert("Couldn't save the archive: " + e.message); }
};
actions.qifCancel = () => { qifState = null; location.hash = '#/more'; render(); };
actions.qifGo = () => {
  const r = qifBuild();
  if (!r.transactions.length) { alert('Nothing to import with these choices.'); return; }
  const L = store.ledger;
  const ops = [];
  const extra = [];
  for (const acc of r.openingUpdates) {
    const sm = r.summary.find((x) => x.id === acc.id);
    const old = accountById(L, acc.id);
    ops.push({ type: 'upsertAccount', account: acc });
    const gap = (old.opening || 0) - sm.closing;
    const cutoff = qifState.plan[sm.name].before;
    if (gap && cutoff) {
      const cat = L.categories.find((c) => c.name === 'Balance adjustment') || r.categories.find((c) => c.name === 'Balance adjustment') || (() => { const c = { id: uid('c'), name: 'Balance adjustment' }; r.categories.push(c); return c; })();
      const d = new Date(Date.parse(cutoff) - 86400000).toISOString().slice(0, 10);
      extra.push({ id: uid('t'), date: d, account: acc.id, amount: gap, payee: 'Balance adjustment', memo: 'Joins Quicken history to existing data', category: cat.id, to: null, cleared: true });
    }
  }
  for (const sec of r.securities) ops.push({ type: 'upsertSecurity', security: sec });
  const guessedQ = fillSimilar(L, r.transactions);
  ops.push({ type: 'importBatch', accounts: r.newAccounts, categories: r.categories, transactions: [...r.transactions, ...extra] });
  if (r.prices.length) ops.push({ type: 'setPrices', prices: r.prices });
  store.apply(...ops);
  toast(`Imported ${r.transactions.length} transactions from Quicken${guessedQ ? `; ${guessedQ} given a category from similar ones` : ''}`);
  qifState = null;
  location.hash = '#/';
};

// ---------------------------------------------------------------- settings
function settingsView() {
  const L = store.ledger;
  const band = L.settings?.taxBand || 'basic';
  const used = [...new Set(L.accounts.map((a) => a.currency || BASE))].filter((c) => c !== BASE);
  const rates = L.settings?.rates || {};
  const curOpts = (sel) => Object.entries(CURRENCIES).map(([k, v]) => `<option value="${k}" ${k === sel ? 'selected' : ''}>${k} · ${v}</option>`).join('');
  const sorted = [...L.accounts].sort((a, b) => (a.closed - b.closed) || a.name.localeCompare(b.name));
  // everyday settings first; prices, rates, closed years, tax figures and starting again under More settings
  const ADV = /<h2>(Share and fund prices|Closed tax years)/;
  const secs = settingsSections.map((fn) => fn());
  if (route()[1] !== 'more') return `<header><a href="#/more" class="back">‹ More</a><a class="link" href="#/help/settings">Help</a></header>
    <h1 class="pad">Settings</h1>
    <section class="card"><p class="small">Each account's currency, tax-free setting and whether it counts in net worth are in that account's Edit. Your tax band is on Reports › Tax.</p></section>
    ${secs.filter((h) => !ADV.test(h)).join('')}
    <nav class="ip-nav"><a class="card link-card" href="#/settings/more"><span><b>More settings</b><small>Share and fund prices, exchange rates, closed tax years, UK tax figures, and starting again</small></span><span class="chev">›</span></a></nav>`;
  return `<header><a href="#/settings" class="back">‹ Settings</a><a class="link" href="#/help/settings">Help</a></header>
    <h1 class="pad">More settings</h1>
    ${secs.filter((h) => ADV.test(h)).join('')}
    <section class="card">
      <h2>Exchange rates</h2>
      ${used.length ? `<p class="foot">Accounts in other currencies show their own currency. Totals, charts and the tax report convert them to pounds at these rates.</p>
        <div class="rates">${used.map((c) => `<label><span>1 ${c} =</span><span class="rate-in">£<input inputmode="decimal" data-act="setRate" data-c="${c}" value="${rates[c] ?? ''}" placeholder="0.0000"></span></label>`).join('')}</div>
        <button data-act="fetchRates">Fill in today's rates</button>
        <p class="foot">${L.settings?.ratesDate ? `Rates last set ${fmtDate(L.settings.ratesDate)}. ` : ''}“Fill in today's rates” asks the European Central Bank's published reference rates (via frankfurter.app) for the currencies above. Only the currency codes are sent, never your figures.</p>`
        : '<p class="foot">All your accounts are in pounds. To use another currency, choose it in the account\'s Edit.</p>'}
    </section>
    <section class="card"><h2>UK tax figures</h2><p class="small">Tax rates, allowances and pension limits were last checked against ${esc(TAX_CHECKED.label)}, and cover tax years up to ${TAX_CHECKED.lastYear}/${String(TAX_CHECKED.lastYear + 1).slice(2)}. After each Budget, or when a new tax year starts, ask for them to be updated.</p></section>
    <h2 class="more-h">Start again</h2>
    <ul class="list danger-zone"><li><a class="row" href="#" data-act="wipe"><span class="neg">Delete all data and start again</span><span>›</span></a></li></ul>`;
}
const acctUpdate = (id, patch) => store.apply({ type: 'upsertAccount', account: { ...accountById(store.ledger, id), ...patch } });
actions.setTax = (el) => acctUpdate(el.dataset.id, { taxFree: !el.checked });
actions.setNW = (el) => acctUpdate(el.dataset.id, { excludeNW: !el.checked });
actions.setCurrency = (el) => {
  const id = el.dataset.id, a = accountById(store.ledger, id);
  const has = store.ledger.transactions.some((t) => t.account === id || t.to === id);
  if (has && !confirm(`Change ${a.name} to ${el.value}? Its amounts stay as they are (they aren't converted), so only do this if the account was set up in the wrong currency.`)) { el.value = a.currency || BASE; return; }
  acctUpdate(id, { currency: el.value });
};
actions.setRate = (el) => {
  clearTimeout(actions._rt);
  actions._rt = setTimeout(() => {
    const v = parseFloat(el.value);
    const rates = { ...(store.ledger.settings?.rates || {}) };
    if (v > 0) rates[el.dataset.c] = v; else delete rates[el.dataset.c];
    store.apply({ type: 'setSettings', settings: { rates, ratesDate: todayISO() } });
  }, 700);
};
actions.fetchRates = async () => {
  const L = store.ledger;
  const used = [...new Set(L.accounts.map((a) => a.currency || BASE))].filter((c) => c !== BASE);
  try {
    const r = await fetch(`https://api.frankfurter.app/latest?from=GBP&to=${used.join(',')}`);
    if (!r.ok) throw new Error(r.status);
    const j = await r.json();
    const rates = { ...(L.settings?.rates || {}) };
    for (const [c, v] of Object.entries(j.rates || {})) rates[c] = +(1 / v).toFixed(6);
    const missing = used.filter((c) => !(j.rates || {})[c]);
    store.apply({ type: 'setSettings', settings: { rates, ratesDate: j.date || todayISO() } });
    toast(missing.length ? `Rates set; none published for ${missing.join(', ')}` : 'Exchange rates updated');
  } catch (e) { alert("Couldn't get rates just now. Enter them by hand instead."); }
};

// ---------------------------------------------------------------- search
const SEARCH_KEY = 'search';
function searchState() { try { return JSON.parse(sessionStorage.getItem(SEARCH_KEY)) || { preset: 'any', kind: 'all' }; } catch { return { preset: 'any', kind: 'all' }; } }
function saveSearch(st) { sessionStorage.setItem(SEARCH_KEY, JSON.stringify(st)); }
function presetRange(preset, st, today) {
  const back = (days) => new Date(Date.parse(today) - days * 86400000).toISOString().slice(0, 10);
  if (preset === '30d') return [back(30), today];
  if (preset === '12m') return [back(365), today];
  if (preset === 'ty') return taxYearRange(taxYearOf(today));
  if (preset === 'lty') return taxYearRange(taxYearOf(today) - 1);
  if (preset === 'cy') return [`${today.slice(0, 4)}-01-01`, `${today.slice(0, 4)}-12-31`];
  if (preset === 'ly') { const y = +today.slice(0, 4) - 1; return [`${y}-01-01`, `${y}-12-31`]; }
  if (preset === 'custom') return [st.from || '', st.to || ''];
  return ['', ''];
}
actions.searchAccount = (el) => { saveSearch({ ...searchState(), account: el.dataset.id }); location.hash = '#/search'; };
function searchView() {
  const L = store.ledger, st = searchState();
  const groups = [...new Set(L.categories.map((c) => c.name.split(':')[0].trim()))].sort();
  const catOpts = `<option value="">Any category</option><option value="none" ${st.category === 'none' ? 'selected' : ''}>Uncategorised</option>
    <optgroup label="Groups">${groups.map((g) => `<option value="group:${esc(g)}" ${st.category === 'group:' + g ? 'selected' : ''}>${esc(g)} (all)</option>`).join('')}</optgroup>
    <optgroup label="Categories">${L.categories.map((c) => `<option value="${c.id}" ${st.category === c.id ? 'selected' : ''}>${esc(c.name)}</option>`).join('')}</optgroup>`;
  const presets = [['any', 'Any time'], ['30d', 'Last 30 days'], ['12m', 'Last 12 months'], ['ty', 'This tax year'], ['lty', 'Last tax year'], ['cy', 'This calendar year'], ['ly', 'Last calendar year'], ['custom', 'Choose dates']];
  return `<header class="top"><h1>Search</h1></header>
    <form class="card search-form" data-act="noop" autocomplete="off">
      <input class="search" type="search" name="text" placeholder="Payee, memo, category or amount" value="${esc(st.text || '')}" data-act="sText">
      <div class="seg small kinds">${[['all', 'All'], ['out', 'Payments'], ['in', 'Deposits'], ['transfer', 'Transfers']].map(([k, l]) => `<button type="button" class="${(st.kind || 'all') === k ? 'on' : ''}" data-act="sKind" data-v="${k}">${l}</button>`).join('')}</div>
      <div class="grid">
        <label><span>Account</span><select data-act="sField" data-f="account"><option value="">All accounts</option>${L.accounts.map((a) => `<option value="${a.id}" ${st.account === a.id ? 'selected' : ''}>${esc(a.name)}</option>`).join('')}</select></label>
        <label><span>Category</span><select data-act="sField" data-f="category">${catOpts}</select></label>
        <label><span>When</span><select data-act="sField" data-f="preset">${presets.map(([k, l]) => `<option value="${k}" ${(st.preset || 'any') === k ? 'selected' : ''}>${l}</option>`).join('')}</select></label>
        <label class="amt-range"><span>Amount between</span><span class="pair"><input inputmode="decimal" placeholder="Min" value="${esc(st.min ?? '')}" data-act="sMoney" data-f="min"><input inputmode="decimal" placeholder="Max" value="${esc(st.max ?? '')}" data-act="sMoney" data-f="max"></span></label>
        ${st.preset === 'custom' ? `<label><span>From</span><input type="date" value="${esc(st.from || '')}" data-act="sDate" data-f="from"></label><label><span>To</span><input type="date" value="${esc(st.to || '')}" data-act="sDate" data-f="to"></label>` : ''}
      </div>
      <button type="button" class="link" data-act="sClear">Clear search</button>
    </form>
    <div id="results">${searchResults()}</div>`;
}
function searchResults() {
  const L = store.ledger, st = searchState(), today = todayISO();
  const [from, to] = presetRange(st.preset || 'any', st, today);
  const q = { text: st.text, account: st.account || '', category: st.category || '', from, to, kind: st.kind || 'all',
    min: st.min !== undefined && st.min !== '' ? parseMoney(st.min) : null, max: st.max !== undefined && st.max !== '' ? parseMoney(st.max) : null };
  const res = searchTransactions(L, q);
  let inn = 0, out = 0;
  for (const r of res) { if (r.txn.to && !q.account) continue; const v = toBase(L, r.amount, currencyOf(L, r.account)); if (v > 0) inn += v; else out -= v; }
  const limit = +sessionStorage.getItem('searchLimit') || 200;
  lastResults = res;
  const selecting = !!selected;
  return `<div class="res-head"><b>${res.length.toLocaleString('en-GB')} transaction${res.length === 1 ? '' : 's'}</b>
      ${res.length ? `<span>In ${fmt(inn)} · Out ${fmt(out)}</span>` : ''}
      ${res.length ? `<span class="res-tools">${selecting ? `<button class="link" data-act="selAll">Select all ${res.length > limit ? limit : res.length}</button> <button class="link" data-act="selDone">Done</button>` : '<button class="link" data-act="selStart">Select to change</button>'}</span>` : ''}</div>
    ${res.length ? `<ul class="list reg">${res.slice(0, limit).map((r) => (selecting ? selectRow(r) : resultRow(r))).join('')}</ul>
      ${res.length > limit ? `<button class="wide" data-act="sMore">Show more (${res.length - limit} left)</button>` : ''}` : '<div class="empty"><p>No transactions match. Try widening the dates or clearing a filter.</p></div>'}
    ${res.length && !q.account ? '<p class="foot pad">Transfers between your own accounts are left out of the in and out totals.</p>' : ''}`;
}
async function viewAttachment(x) {
  try {
    toast('Opening…');
    const blob = await store.storage.downloadBlob(x.path);
    const url = URL.createObjectURL(blob);
    if ((x.type || blob.type || '').startsWith('image/')) {
      const w = document.createElement('div'); w.className = 'modal viewer';
      w.innerHTML = `<div class="viewer-inner"><button class="link viewer-x">Close</button><img src="${url}" alt="${esc(x.name)}"></div>`;
      document.body.appendChild(w);
      w.addEventListener('click', (e) => { if (e.target === w || e.target.classList.contains('viewer-x')) { w.remove(); URL.revokeObjectURL(url); } });
    } else { const a = document.createElement('a'); a.href = url; a.target = '_blank'; a.rel = 'noopener'; a.download = x.name; a.click(); setTimeout(() => URL.revokeObjectURL(url), 60000); }
  } catch (e) { alert("Couldn't open it: " + e.message); }
}

// ---- bulk changes to search results
let selected = null, lastResults = [];
function selectRow(r) {
  const t = r.txn, L = store.ledger;
  return `<li><label class="row txn sel-row"><input type="checkbox" data-act="selOne" data-id="${t.id}" ${selected.has(t.id) ? 'checked' : ''}>
    <span class="d">${fmtDateShort(t.date)}</span><span class="p"><b>${esc(t.payee || (t.to ? 'Transfer' : '—'))}</b><small>${esc(accountById(L, r.account)?.name || '')} · ${esc(t.to ? 'Transfer' : t.splits?.length ? 'Split' : categoryName(L, t.category) || 'Uncategorised')}</small></span>
    <span class="a"><b class="${r.amount < 0 ? 'neg' : 'pos'}">${fmt(r.amount, currencyOf(L, r.account))}</b></span></label></li>`;
}
function selBar() {
  if (!selected) return '';
  const n = selected.size;
  return `<div class="sel-bar"><b>${n} selected</b><div class="sel-acts">
    <button data-act="bulkCat" ${n ? '' : 'disabled'}>Category</button><button data-act="bulkPayee" ${n ? '' : 'disabled'}>Payee</button>
    <button data-act="bulkReplace" ${n ? '' : 'disabled'}>Find and replace</button><button data-act="bulkClear" ${n ? '' : 'disabled'}>Cleared</button>
    <button class="danger" data-act="bulkDelete" ${n ? '' : 'disabled'}>Delete</button></div></div>`;
}
const refreshSel = () => { refreshResults(); const b = $('.sel-bar'); if (b) b.outerHTML = selBar(); else document.body.insertAdjacentHTML('beforeend', selBar()); bind($('.sel-bar') || document.body); };
actions.selStart = () => { selected = new Set(); refreshSel(); };
actions.selDone = () => { selected = null; $('.sel-bar')?.remove(); refreshResults(); };
actions.selOne = (el) => { el.checked ? selected.add(el.dataset.id) : selected.delete(el.dataset.id); const b = $('.sel-bar b'); if (b) b.textContent = `${selected.size} selected`; $$('.sel-bar button').forEach((x) => { x.disabled = !selected.size; }); };
actions.selAll = () => { const limit = +sessionStorage.getItem('searchLimit') || 200; lastResults.slice(0, limit).forEach((r) => selected.add(r.txn.id)); refreshSel(); };
const selTxns = () => store.ledger.transactions.filter((t) => selected.has(t.id));
const bulkDone = (msg) => { selected = new Set(); toast(msg + ' · Undo is at the top'); refreshSel(); };
actions.bulkCat = () => {
  const txns = selTxns().filter((t) => !t.to && !t.splits?.length && !t.inv);
  const skipped = selected.size - txns.length;
  const wrap = modal('Change category', `<form class="form"><p class="small">${txns.length} transaction${txns.length === 1 ? '' : 's'} will change.${skipped ? ` ${skipped} transfer${skipped === 1 ? '' : 's'}, split or investment transaction${skipped === 1 ? '' : 's'} will be left as they are.` : ''}</p>
    <label><span>New category</span><select name="category">${categoryOptions(null)}</select></label>
    <label class="check"><input type="checkbox" name="remember" checked> Also use this category for these payees in future</label>
    <div class="buttons"><button class="primary">Change ${txns.length}</button></div></form>`);
  const form = $('form', wrap); onNewCategory(form.category);
  form.addEventListener('submit', (e) => {
    e.preventDefault();
    const c = form.category.value || null;
    const ops = [{ type: 'bulkPatch', patches: txns.map((t) => ({ id: t.id, category: c })) }];
    if (form.remember.checked) ops.push({ type: 'payeeCategory', names: [...new Set(txns.map((t) => t.payee).filter(Boolean))], category: c });
    store.apply(...ops);
    closeModal(); bulkDone(`Changed ${txns.length}`);
  });
};
actions.bulkPayee = () => {
  const n = prompt(`New payee name for ${selected.size} transaction${selected.size === 1 ? '' : 's'}`);
  if (n === null) return;
  store.apply({ type: 'bulkPatch', patches: selTxns().map((t) => ({ id: t.id, payee: n.trim() })) });
  bulkDone(`Renamed ${selected.size}`);
};
actions.bulkReplace = () => {
  const wrap = modal('Find and replace', `<form class="form"><p class="small">In the payee and memo of the ${selected.size} selected transactions. Upper and lower case are ignored when finding.</p>
    <label><span>Find</span><input name="find" required></label><label><span>Replace with</span><input name="rep"></label>
    <p class="small" id="frCount"></p><div class="buttons"><button class="primary">Replace</button></div></form>`);
  const form = $('form', wrap);
  const re = () => new RegExp(form.find.value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'gi');
  form.find.addEventListener('input', () => { if (!form.find.value) return; const r = re(); $('#frCount').textContent = `${selTxns().filter((t) => r.test(t.payee || '') || (r.lastIndex = 0, r.test(t.memo || ''))).length} contain it`; });
  form.addEventListener('submit', (e) => {
    e.preventDefault();
    const patches = [];
    for (const t of selTxns()) {
      const p = (t.payee || '').replace(re(), form.rep.value), m = (t.memo || '').replace(re(), form.rep.value);
      if (p !== (t.payee || '') || m !== (t.memo || '')) patches.push({ id: t.id, payee: p.trim(), memo: m.trim() });
    }
    if (patches.length) store.apply({ type: 'bulkPatch', patches });
    closeModal(); bulkDone(`Changed ${patches.length}`);
  });
};
actions.bulkClear = () => { store.apply({ type: 'bulkPatch', patches: selTxns().map((t) => ({ id: t.id, cleared: true })) }); bulkDone(`Marked ${selected.size} cleared`); };
actions.bulkDelete = () => {
  const n = selected.size;
  if (!confirm(`Delete ${n} transaction${n === 1 ? '' : 's'}? Transfers are removed from both accounts. You can undo this straight afterwards.`)) return;
  store.apply({ type: 'bulkDelete', ids: [...selected] });
  bulkDone(`Deleted ${n}`);
};

function resultRow(r) {
  const L = store.ledger, t = r.txn, cur = currencyOf(L, r.account);
  const other = t.to ? (r.account === t.account ? t.to : t.account) : null;
  const label = other ? `${r.amount < 0 ? '→' : '←'} ${esc(accountById(L, other)?.name || '?')}`
    : t.inv ? esc(api.invLabel ? api.invLabel(t) : '') : t.splits?.length ? 'Split: ' + t.splits.map((p) => esc(categoryName(L, p.category) || 'Uncategorised')).join(', ') : esc(categoryName(L, t.category) || 'Uncategorised');
  return `<li><a href="#" class="row txn" data-act="editTxn" data-id="${t.id}">
    <span class="d">${fmtDate(t.date)}</span>
    <span class="p"><b>${esc(t.payee || (other ? 'Transfer' : '—'))}</b><small>${esc(accountById(L, r.account)?.name || '')} · ${label}${t.memo ? ' · ' + esc(t.memo) : ''}</small></span>
    <span class="a"><b class="${r.amount < 0 ? 'neg' : 'pos'}">${fmt(r.amount, cur)}</b></span></a></li>`;
}
function refreshResults() {
  const box = $('#results'); if (!box) return;
  box.innerHTML = searchResults(); bind(box);
}
const sUpdate = (patch, full = false) => { saveSearch({ ...searchState(), ...patch }); sessionStorage.removeItem('searchLimit'); full ? render() : refreshResults(); };
actions.noop = () => {};
actions.sText = (el) => { clearTimeout(actions._sq); actions._sq = setTimeout(() => sUpdate({ text: el.value }), 250); };
actions.sKind = (el) => { $$('.kinds button').forEach((b) => b.classList.toggle('on', b === el)); sUpdate({ kind: el.dataset.v }); };
actions.sField = (el) => sUpdate({ [el.dataset.f]: el.value }, el.dataset.f === 'preset');
actions.sDate = (el) => sUpdate({ [el.dataset.f]: el.value });
actions.sMoney = (el) => { clearTimeout(actions._sm); actions._sm = setTimeout(() => sUpdate({ [el.dataset.f]: el.value.trim() }), 400); };
actions.sClear = () => { saveSearch({ preset: 'any', kind: 'all' }); render(); };
actions.sMore = () => { sessionStorage.setItem('searchLimit', String((+sessionStorage.getItem('searchLimit') || 200) + 300)); refreshResults(); };

// ---------------------------------------------------------------- category drill-down
function categoryView(group) {
  const L = store.ledger, today = todayISO();
  const P = period(L, today);
  const d = categoryDetail(L, group, P.from, P.to);
  const maxSub = Math.max(1, ...d.subs.map((x) => x.value));
  const rows = d.months.map((m) => ({ label: monthLabel(m.month, false), tip: monthLabel(m.month), value: m.value }));
  const avg = d.months.length ? Math.round(d.total / d.months.length) : 0;
  const years = taxYearsWithData(L, today);
  return `<header><a href="#/reports" class="back">‹ Reports</a><a class="link" href="#/search" data-act="catSearch" data-g="${esc(group)}">Search these</a></header>
    <h1 class="pad">${esc(group)}</h1>
    <label class="period"><span class="sr">Period</span><select data-act="period">
      <option value="12m" ${P.key === '12m' ? 'selected' : ''}>Last 12 months</option>
      ${years.map((y) => `<option value="ty:${y}" ${P.key === 'ty:' + y ? 'selected' : ''}>${taxYearLabel(y)} tax year</option>`).join('')}
    </select></label>
    <section class="card report">
      <div class="stat-row"><div><span>Total</span><b>${fmt(d.total)}</b></div><div><span>Monthly average</span><b>${fmt(avg)}</b></div><div><span>Transactions</span><b>${d.rows.length}</b></div></div>
      ${chart((h) => bars(h, rows))}
    </section>
    ${d.subs.length > 1 ? `<section class="card report"><div class="report-head"><h2>Breakdown</h2></div>
      <ul class="hbars">${d.subs.map((x) => `<li><span class="hb-name">${esc(x.name)}</span><span class="hb-val">${fmt(x.value)}</span><span class="hb-pct">${d.total ? Math.round((x.value / d.total) * 100) : 0}%</span>
        <span class="hb-track"><span class="hb-bar" style="width:${Math.max(1.5, (x.value / maxSub) * 100).toFixed(1)}%"></span></span></li>`).join('')}</ul></section>` : ''}
    <div class="period-head"><h2>Transactions</h2><span>${esc(P.label)}</span></div>
    ${d.rows.length ? `<ul class="list reg">${d.rows.slice(0, 400).map((r) => resultRow({ txn: r.txn, amount: r.txn.amount, account: r.txn.account })).join('')}</ul>` : '<div class="empty"><p>No transactions in this period.</p></div>'}`;
}
actions.catSearch = (el) => {
  const P = period(store.ledger, todayISO());
  saveSearch({ preset: 'custom', from: P.from, to: P.to, kind: 'out', category: 'group:' + el.dataset.g });
  location.hash = '#/search';
};

// ---------------------------------------------------------------- export to Quicken
actions.exportQif = () => {
  const L = store.ledger, today = todayISO();
  const years = taxYearsWithData(L, today);
  const wrap = modal('Export to Quicken', `<form class="form">
    <p class="small">Creates a QIF file that Quicken for Windows can import. In Quicken choose <b>File › File Import › QIF File</b>, pick the file, and choose <b>All accounts</b>. Importing into a new Quicken file avoids doubling up transactions that are already there.</p>
    <label><span>Accounts</span><select name="scope"><option value="all">All accounts (${L.accounts.length})</option>${L.accounts.map((a) => `<option value="${a.id}">${esc(a.name)}</option>`).join('')}</select></label>
    <label><span>Dates</span><select name="range"><option value="all">All history</option>${years.map((y) => `<option value="ty:${y}">${taxYearLabel(y)} tax year</option>`).join('')}<option value="custom">Choose dates</option></select></label>
    <div class="two custom" style="display:none"><label><span>From</span><input type="date" name="from"></label><label><span>To</span><input type="date" name="to"></label></div>
    ${L.accounts.some((a) => (a.currency || BASE) !== BASE) ? '<p class="hint">QIF files have no currency. Each account is exported in its own currency, so set up matching currencies in Quicken.</p>' : ''}
    <div class="buttons"><button type="button" data-close>Cancel</button><button class="primary">Create QIF file</button></div>
  </form>`);
  const form = $('form', wrap);
  form.range.addEventListener('change', () => { $('.custom', form).style.display = form.range.value === 'custom' ? '' : 'none'; });
  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    let from = '', to = '';
    if (form.range.value.startsWith('ty:')) [from, to] = taxYearRange(+form.range.value.slice(3));
    else if (form.range.value === 'custom') { from = form.from.value; to = form.to.value; }
    const res = exportQIF(L, { from, to, accountIds: form.scope.value === 'all' ? null : [form.scope.value] });
    const blob = new Blob([toWindows1252(res.text)], { type: 'application/qif' });
    const name = 'Finances export.qif';
    closeModal();
    toast('Saving QIF file…');
    let item = null;
    try { item = await store.storage.upload(name, blob); } catch (err) { /* still offer the download */ }
    const done = modal('Quicken file ready', `<div class="form">
      <p>${res.count.toLocaleString('en-GB')} transactions from ${res.accounts} account${res.accounts === 1 ? '' : 's'}.${item ? ` Saved as <b>${name}</b> in OneDrive, in <i>Apps › ${esc(ctx.appFolderName)}</i>.` : ''}</p>
      <p class="small">On your Windows PC, open that file from your OneDrive folder in Quicken (<b>File › File Import › QIF File</b>, account: <b>All accounts</b>), or download a copy here.</p>
      <button class="btn primary" data-dl>Download QIF file</button>
    </div>`);
    $('[data-dl]', done).addEventListener('click', () => {
      const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = name; a.click();
      setTimeout(() => URL.revokeObjectURL(a.href), 5000);
    });
  });
};

// ---------------------------------------------------------------- help
function helpView(section) {
  if (!HELP) { import('./help.js').then((m) => { HELP = m.HELP; TOPICS = m.TOPICS; GOOD_TO_KNOW = m.GOOD_TO_KNOW; render(); }).catch(() => toast("Couldn't load Help. Check your connection.")); return '<header><a href="#/more" class="back">‹ More</a></header><h1 class="pad">Help</h1><p class="pad small">Loading…</p>'; }
  const byId = new Map(HELP.map((h) => [h.id, h]));
  if (section) setTimeout(() => { const d = document.getElementById('h-' + section); if (d) { d.open = true; d.scrollIntoView({ block: 'start' }); window.scrollBy(0, -10); } }, 0);
  return `<header><a href="#/more" class="back">‹ More</a></header>
    <h1 class="pad">Help</h1>
    <div class="help-search card"><input type="search" class="hs-in" placeholder="Search help, e.g. inbox, ISA, backup" data-act="helpSearch" aria-label="Search help"><p class="small hs-none" hidden>Nothing found. Try another word.</p></div>
    <section class="card help-good"><h2>Good to know</h2>${GOOD_TO_KNOW}</section>
    ${TOPICS.map((t) => `<section class="help-topic"><h2 class="more-h pad">${t.title}</h2>
      ${t.items.map(([id, q]) => { const h = byId.get(id); return h ? `<details class="card help-q" id="h-${id}" ${section === id ? 'open' : ''}><summary>${esc(q)}</summary><div class="help-a">${h.html}</div></details>` : ''; }).join('')}</section>`).join('')}
    <p class="foot pad center">${BRAND.name}</p>`;
}
// Filters the questions as you type, without redrawing the screen
actions.helpSearch = (el) => {
  const q = el.value.trim().toLowerCase();
  let shown = 0;
  $$('.help-q').forEach((d) => {
    const hit = !q || d.textContent.toLowerCase().includes(q);
    d.hidden = !hit; if (hit) shown++;
    if (q && hit && !d.dataset.was) { d.dataset.was = d.open ? '1' : '0'; } if (q && hit) d.open = q.length > 2 && shown <= 3;
    if (!q && d.dataset.was) { d.open = d.dataset.was === '1'; delete d.dataset.was; }
  });
  $$('.help-topic').forEach((t) => { t.hidden = !$$('.help-q', t).some((d) => !d.hidden); });
  const none = $('.hs-none'); if (none) none.hidden = shown > 0;
};

// ---------------------------------------------------------------- toast
export function toast(msg) {
  let t = $('.toast');
  if (!t) { t = document.createElement('div'); t.className = 'toast'; t.setAttribute('role', 'status'); t.setAttribute('aria-live', 'polite'); document.body.appendChild(t); }
  t.textContent = msg; t.classList.add('show');
  clearTimeout(toast._t); toast._t = setTimeout(() => t.classList.remove('show'), 2500);
}

export { emptyLedger };
