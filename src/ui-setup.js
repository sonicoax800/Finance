// Guided set-up for a new file: about you, accounts and balances, bringing in history, pensions, safety.
import { uid, todayISO, parseMoney, fmt } from './ledger.js';

const STARTER = [
  ['current', 'Current account', ''], ['savings', 'Savings', ''], ['credit', 'Credit card', ''], ['isa', 'ISA', ''], ['loan', 'Mortgage', ''],
];
const CATS = ['Bills: Council tax', 'Bills: Energy', 'Bills: Broadband', 'Bills: Phone', 'Groceries', 'Eating out', 'Fuel', 'Transport', 'Home', 'Clothes', 'Holidays', 'Health', 'Gifts', 'Entertainment', 'Salary', 'Interest', 'Dividends', 'Gift Aid donations'];

export function installSetup(api) {
  const { esc, $, $$, actions, views } = api;
  const L = () => api.L;
  const step = () => +(sessionStorage.getItem('setupStep') || 0);
  const go = (n) => { sessionStorage.setItem('setupStep', String(n)); location.hash = '#/setup'; api.render(); window.scrollTo(0, 0); };
  const STEPS = ['About you', 'Your accounts', 'Your history', 'Pensions', 'Keeping it safe'];

  views.setup = () => {
    const n = Math.min(step(), STEPS.length - 1), l = L();
    const dots = `<ol class="steps" aria-label="Set-up steps">${STEPS.map((s, i) => `<li class="${i === n ? 'on' : i < n ? 'done' : ''}" ${i === n ? 'aria-current="step"' : ''}><span>${i + 1}</span>${s}</li>`).join('')}</ol>`;
    const nav = (next = 'Next', skip = true) => `<div class="buttons setup-nav">${n ? '<button data-act="setupBack">Back</button>' : '<span></span>'}${skip && n < STEPS.length - 1 ? '<button class="link" data-act="setupNext">Skip</button>' : ''}<button class="primary" data-act="${n === 1 ? 'setupAccounts' : n === 0 ? 'setupAbout' : 'setupNext'}">${next}</button></div>`;
    let body = '';
    if (n === 0) body = `<section class="card"><h2>Welcome</h2>
      <p>A few questions to set things up. Everything stays in your own OneDrive; you can change any of it later.</p>
      <form class="form" id="setupAbout">
        <label><span>Your date of birth (for pensions and State Pension age)</span><input type="date" name="dob" value="${esc(l.settings?.dob || '')}"></label>
        <label><span>Your income before tax this year, roughly (for tax estimates)</span><input name="income" inputmode="decimal" placeholder="£" value=""></label>
        <label class="check"><input type="checkbox" name="cats" ${l.categories.length ? '' : 'checked'}> Add a starter set of categories (bills, groceries, salary and so on)</label>
      </form>${nav('Next', false)}</section>`;
    if (n === 1) body = `<section class="card"><h2>Your accounts</h2>
      <p class="small">Add the accounts you use, with today's balance. Leave a row blank to skip it. Pensions come in step 4.</p>
      <form class="form" id="setupAccounts"><div class="setup-accts">${(l.accounts.length ? [['current', '']] : STARTER).map(([type, name], i) => row(i, type, name)).join('')}</div>
        ${l.accounts.length ? `<p class="small">You already have ${l.accounts.length} account${l.accounts.length === 1 ? '' : 's'}. Add more here or carry on.</p>` : ''}
        <button type="button" class="link" data-act="setupAddRow">＋ Another account</button></form>${nav('Save and next')}</section>`;
    if (n === 2) body = `<section class="card"><h2>Bring in your history</h2>
      <p>Optional, and you can do it any time from More.</p>
      <ul class="list mlist">
        <li><a class="row" href="#/import"><span class="p"><b>Excel workbook</b><small>One tab per account, as you have now</small></span><span>›</span></a></li>
        <li><a class="row" href="#/bank"><span class="p"><b>Bank statements</b><small>CSV, OFX, PDF or a screenshot</small></span><span>›</span></a></li>
        <li><a class="row" href="#/qif"><span class="p"><b>Quicken</b><small>A QIF export</small></span><span>›</span></a></li>
      </ul><p class="small">Come back to set-up afterwards from More › Guided set-up.</p>${nav()}</section>`;
    if (n === 3) body = `<section class="card"><h2>Pensions</h2>
      <p>Add each workplace or personal pension pot, final salary scheme and your State Pension forecast, so the app can show your retirement income.</p>
      <div class="btn-row"><button class="primary" data-act="penNewFromSetup">Add a pension</button><a class="btn" href="#/pensions">See Pensions</a></div>
      <p class="small">${l.accounts.filter((a) => a.type === 'pension').length} added so far.</p>${nav()}</section>`;
    if (n === 4) body = `<section class="card"><h2>Keeping it safe</h2>
      <ul class="tips"><li><b>Backups</b><span>A copy of your file is saved in your OneDrive every week. Change it in More › Backups.</span></li>
        <li><b>Lock</b><span>Set a passcode or Face ID / Windows Hello in Settings so the app locks when you leave it.</span></li>
        <li><b>On each device</b><span>Sign in with the same Microsoft account on your iPhone, iPad and PC; they all use the same file. Add it to your Home Screen or install it from More.</span></li></ul>
      <div class="buttons setup-nav"><button data-act="setupBack">Back</button><span></span><button class="primary" data-act="setupDone">Finish</button></div></section>`;
    return `<header><a href="#/more" class="back">‹ More</a><a class="link" href="#/help">Help</a></header>
      <h1 class="pad">Set up</h1>${dots}${body}`;
  };
  const row = (i, type = 'current', name = '') => `<div class="setup-acct"><select name="type${i}" aria-label="Type">${Object.entries({ current: 'Current account', savings: 'Savings', isa: 'ISA', credit: 'Credit card', loan: 'Loan or mortgage', investment: 'Investment', cash: 'Cash' }).map(([k, v]) => `<option value="${k}" ${k === type ? 'selected' : ''}>${v}</option>`).join('')}</select>
    <input name="name${i}" placeholder="Name, e.g. Nationwide FlexDirect" value="" aria-label="Account name" data-default="${esc(name)}"><input name="bal${i}" inputmode="decimal" placeholder="Balance £" aria-label="Balance"></div>`;
  actions.setupAddRow = () => { const box = $('.setup-accts'); box.insertAdjacentHTML('beforeend', row(box.children.length)); $$('input', box.lastElementChild)[0].focus(); };
  actions.setupNext = () => go(step() + 1);
  actions.setupBack = () => go(Math.max(0, step() - 1));
  actions.setupAbout = () => {
    const f = $('#setupAbout'), ops = [];
    const settings = {};
    if (f.dob.value) settings.dob = f.dob.value;
    const inc = parseMoney(f.income.value);
    if (inc) { const y = +todayISO().slice(0, 4) - (todayISO().slice(5) < '04-06' ? 1 : 0); settings.income = { ...(L().settings?.income || {}), [y]: Math.abs(inc) }; }
    if (Object.keys(settings).length) ops.push({ type: 'setSettings', settings });
    if (f.cats.checked) for (const name of CATS) if (!L().categories.some((c) => c.name === name)) ops.push({ type: 'upsertCategory', category: { id: uid('c'), name } });
    if (ops.length) api.store.apply(...ops);
    go(1);
  };
  actions.setupAccounts = () => {
    const f = $('#setupAccounts'), ops = [];
    $$('.setup-acct', f).forEach((r) => {
      const [sel, nm, bal] = [$('select', r), ...$$('input', r)];
      const b = parseMoney(bal.value);
      const name = nm.value.trim() || (b != null ? nm.dataset.default : '');
      if (!name) return;
      let opening = b || 0;
      if (['credit', 'loan'].includes(sel.value)) opening = -Math.abs(opening);
      ops.push({ type: 'upsertAccount', account: { id: uid('a'), name, type: sel.value, opening, openedOn: todayISO() } });
    });
    if (ops.length) { api.store.apply(...ops); api.toast(`${ops.length} account${ops.length === 1 ? '' : 's'} added`); }
    go(2);
  };
  actions.penNewFromSetup = () => { location.hash = '#/pensions'; setTimeout(() => api.actions.penNew?.(), 200); };
  actions.setupDone = () => { sessionStorage.removeItem('setupStep'); api.store.apply({ type: 'setSettings', settings: { setupDone: todayISO() }, noUndo: true }); location.hash = '#/'; };
}
