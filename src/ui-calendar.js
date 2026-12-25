// A month calendar of scheduled payments: entered ones earlier in the month, expected ones to come.
import { fmt, fmtDate, todayISO, accountById, currencyOf, toBase } from './ledger.js';
import { expandSchedules } from './plan.js';

export function installCalendar(api) {
  const { esc, actions } = api;
  const L = () => api.L;
  const whole = (p) => fmt(Math.round((p || 0) / 100) * 100).replace(/\.00$/, '');
  const addM = (k, n) => { const d = new Date(Date.UTC(+k.slice(0, 4), +k.slice(5, 7) - 1 + n, 1)); return d.toISOString().slice(0, 7); };
  const monthEnd = (k) => new Date(Date.UTC(+k.slice(0, 4), +k.slice(5, 7), 0)).toISOString().slice(0, 10);

  api.billCalendar = () => {
    const l = L(), today = todayISO();
    const k = sessionStorage.getItem('calMonth') || today.slice(0, 7);
    const from = k + '-01', to = monthEnd(k);
    const items = [];
    // already entered from a schedule this month
    for (const t of l.transactions) if (t.scheduleId && t.date >= from && t.date <= to) items.push({ date: t.date, txn: t, entered: true });
    // still to come (or due and not yet entered)
    for (const e of expandSchedules(l, from, to)) items.push({ date: e.date, txn: e.txn, schedule: e.schedule, due: e.date <= today });
    const byDay = new Map();
    for (const it of items) (byDay.get(it.date) || byDay.set(it.date, []).get(it.date)).push(it);
    const out = items.filter((i) => !i.txn.to && i.txn.amount < 0).reduce((s, i) => s - toBase(l, i.txn.amount, currencyOf(l, i.txn.account)), 0);
    const inn = items.filter((i) => !i.txn.to && i.txn.amount > 0).reduce((s, i) => s + toBase(l, i.txn.amount, currencyOf(l, i.txn.account)), 0);
    const first = new Date(Date.UTC(+k.slice(0, 4), +k.slice(5, 7) - 1, 1));
    const lead = (first.getUTCDay() + 6) % 7; // Monday first
    const days = +to.slice(8);
    const maxOut = Math.max(1, ...[...byDay.values()].map((list) => list.reduce((s, i) => s + (i.txn.to || i.txn.amount > 0 ? 0 : -i.txn.amount), 0)));
    const sel = sessionStorage.getItem('calDay');
    const selDay = sel && sel.startsWith(k) ? sel : (today.startsWith(k) ? today : null);
    const cells = [];
    for (let i = 0; i < lead; i++) cells.push('<span class="cd pad"></span>');
    for (let d = 1; d <= days; d++) {
      const iso = `${k}-${String(d).padStart(2, '0')}`, list = byDay.get(iso) || [];
      const spend = list.reduce((s, i) => s + (i.txn.to || i.txn.amount > 0 ? 0 : -i.txn.amount), 0);
      const heat = spend ? Math.min(4, 1 + Math.floor((spend / maxOut) * 3.99)) : 0;
      cells.push(`<button class="cd h${heat} ${iso === today ? 'today' : ''} ${iso === selDay ? 'sel' : ''} ${iso < today ? 'past' : ''}" data-act="calDay" data-d="${iso}" aria-label="${fmtDate(iso)}: ${list.length ? `${list.length} payment${list.length === 1 ? '' : 's'}${spend ? `, ${whole(spend)} out` : ''}` : 'nothing'}"><b>${d}</b>${list.length ? `<small>${spend ? whole(spend) : '+'}</small>` : ''}</button>`);
    }
    const dayList = selDay ? (byDay.get(selDay) || []) : [];
    const name = new Date(Date.UTC(+k.slice(0, 4), +k.slice(5, 7) - 1, 1)).toLocaleDateString('en-GB', { month: 'long', year: 'numeric', timeZone: 'UTC' });
    return `<nav class="rev-nav cal-nav"><a href="#" data-act="calMonth" data-n="-1">‹ ${esc(new Date(Date.parse(addM(k, -1) + '-01')).toLocaleDateString('en-GB', { month: 'short', timeZone: 'UTC' }))}</a><b>${name}</b><a href="#" data-act="calMonth" data-n="1">${esc(new Date(Date.parse(addM(k, 1) + '-01')).toLocaleDateString('en-GB', { month: 'short', timeZone: 'UTC' }))} ›</a></nav>
      <section class="card"><div class="stat-row"><div><span>Going out</span><b>${whole(out)}</b></div><div><span>Coming in</span><b>${whole(inn)}</b></div><div><span>Payments</span><b>${items.length}</b></div></div>
        <div class="cal-head" aria-hidden="true">${['M', 'T', 'W', 'T', 'F', 'S', 'S'].map((x) => `<span>${x}</span>`).join('')}</div>
        <div class="cal-grid">${cells.join('')}</div>
        <p class="foot">Scheduled payments only: entered ones earlier in the month and expected ones to come. Darker days have more going out. Transfers between your accounts are listed but not counted.</p></section>
      ${selDay ? `<div class="period-head"><h2>${fmtDate(selDay)}</h2></div>${dayList.length ? `<ul class="list">${dayList.map((i) => { const t = i.txn; const a = accountById(l, t.account);
        return `<li><a class="row" href="#" data-act="${i.entered ? 'editTxn' : 'editSchedule'}" data-id="${i.entered ? t.id : i.schedule.id}"><span class="p"><b>${esc(t.payee || (t.to ? 'Transfer' : '—'))}</b><small>${esc(a?.name || '')}${t.to ? ` to ${esc(accountById(l, t.to)?.name || '')}` : ''} · ${i.entered ? 'entered' : i.due ? 'due, not entered yet' : 'expected'}</small></span><span class="a"><b class="${!t.to && t.amount < 0 ? 'neg' : 'pos'}">${fmt(t.to ? Math.abs(t.amount) : t.amount, currencyOf(l, t.account))}</b></span></a></li>`; }).join('')}</ul>` : '<p class="pad small">No scheduled payments on this day.</p>'}` : ''}`;
  };
  actions.calMonth = (el) => { const k = sessionStorage.getItem('calMonth') || todayISO().slice(0, 7); sessionStorage.setItem('calMonth', addM(k, +el.dataset.n)); sessionStorage.removeItem('calDay'); api.render(); };
  actions.calDay = (el) => { sessionStorage.setItem('calDay', el.dataset.d); api.render(); };
}
