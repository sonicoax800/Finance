// Pensions › Income › Income target: choose how pots and accounts top up guaranteed income to a
// monthly target after tax, and see each part year by year.
import { fmt, fmtDate, todayISO, parseMoney } from './ledger.js';
import { targetPlan, targetSettings, USES, METHODS } from './target.js';
import { stackedBars, sparkline } from './charts.js';

const COLORS = ['var(--pot-1)', 'var(--pot-3)', 'var(--pot-2)', 'var(--pot-4)', 'var(--pot-5)', 'var(--pot-6)', '#7a6cd8', '#5d8a99'];

export function installTarget(api) {
  const { esc, actions, views } = api;
  const L = () => api.L;
  const whole = (p) => fmt(Math.round((p || 0) / 100) * 100).replace(/\.00$/, '');
  const dobOf = () => { const d = L().settings?.dob; return d && !/^\d{4}$/.test(String(d)) ? d : null; };
  const cfg = () => targetSettings(L());
  const save = (patch) => api.store.apply({ type: 'setSettings', settings: { penTarget: { ...cfg(), ...patch } }, noUndo: true, noAudit: true });
  const saveSrc = (id, patch) => { const c = cfg(); save({ sources: { ...c.sources, [id]: { ...(c.sources?.[id] || {}), ...patch } } }); };
  const setPen = (id, patch) => { const a = L().accounts.find((x) => x.id === id); if (a) api.store.apply({ type: 'upsertAccount', account: { ...a, pension: { ...a.pension, ...patch } } }); };
  const pctVal = (v) => (v == null ? '' : String(v));
  // folds you open stay open as figures change
  const opened = () => { try { return JSON.parse(sessionStorage.getItem('tgOpen') || '{}'); } catch { return {}; } };
  document.addEventListener('toggle', (e) => {
    const d = e.target; if (!d.matches?.('details[data-fold]')) return;
    const o = opened(); o[d.dataset.fold] = d.open; sessionStorage.setItem('tgOpen', JSON.stringify(o));
  }, true);
  const isOpen = (k, dflt) => (k in opened() ? opened()[k] : dflt);

  // the summary on Pensions › Income
  api.targetCard = () => {
    const dob = dobOf(); if (!dob) return '';
    const T = targetPlan(L(), todayISO(), dob);
    if (T.needDob || !T.rows.length) return '';
    const msg = T.firstShort ? `Short from age ${T.firstShort.age}, by up to ${whole(Math.max(...T.short.map((r) => r.gap)) / 12)} a month` : `Met every year to ${T.untilAge}`;
    return `<a class="card link-card target-link" href="#/target"><span><b>Income target: ${whole(T.target / 12)} a month after tax</b><small>${msg}. Choose how each pot and account tops up your final salary and State Pension.</small></span><span class="chev">›</span></a>`;
  };

  views.target = () => {
    const l = L(), today = todayISO(), dob = dobOf();
    const head = '<header><a href="#/pensions/income" class="back">‹ Income</a><a class="link" href="#/help/pensions">Help</a></header><h1 class="pad">Income target</h1>';
    if (!dob) return `${head}<section class="card"><p class="small">Add your date of birth on the Pensions tab first.</p></section>`;
    const T = targetPlan(l, today, dob);
    const c = T.cfg;
    const used = T.srcs.filter((s) => s.use !== 'off');
    // the chart: each part after tax, stacked, against the target
    const parts = [{ id: 'db', name: 'Final salary' }, { id: 'state', name: 'State Pension' }, ...used.map((s) => ({ id: s.id, name: s.a.name }))];
    const series = parts.map((p, k) => ({ ...p, color: COLORS[k % COLORS.length] }));
    const live = series.filter((p) => T.rows.some((r) => (r.after[p.id] || 0) > 0));
    const rows = T.rows.map((r) => ({ label: String(r.age), tip: `Age ${r.age} · ${r.from.slice(0, 4)}${r.gap > 1200 ? ` · short ${whole(r.gap / 12)} a month` : ''}`, parts: live.map((p) => Math.round((r.after[p.id] || 0) / 12)) }));
    const chart = api.chart((h) => stackedBars(h, rows, live, { line: { name: 'Target', color: 'var(--ink)', values: T.rows.map((r) => Math.round(r.target / 12)) }, height: 220 }));
    const first = T.rows[0];
    const status = T.firstShort
      ? `<p class="bill-warn">From age ${T.firstShort.age} your income falls short of the target, by up to ${whole(Math.max(...T.short.map((r) => r.gap)) / 12)} a month (${T.short.length} year${T.short.length === 1 ? '' : 's'} in all). Use another pot or account, or lower the target.</p>`
      : `<p class="bill-ok">✓ Your target is met every year to ${T.untilAge}.</p>`;
    // guaranteed income
    const gtd = [...T.finals.filter((x) => x.amount).map((x) => `<li><span>${esc(x.a.name)}</span><span>${whole(x.amount)} a year from ${fmtDate(x.from)}${x.lump ? `, ${whole(x.lump)} lump sum` : ''}</span></li>`),
      ...T.states.filter((x) => x.amount).map((x) => `<li><span>${esc(x.a.name)}</span><span>${whole(x.amount)} a year from ${fmtDate(x.from)}</span></li>`)].join('');
    const n = T.srcs.length;
    const srcCard = (s, i) => {
      const sr = T.rows.map((r) => r.per[s.id]?.cash || 0), tookAt = T.rows.filter((r) => r.per[s.id]);
      const firstTake = tookAt[0], bal = T.rows.map((r) => r.bal[s.id] || 0);
      const result = s.use === 'off' ? 'Not used.' : !firstTake ? 'Not needed: your target is already met.'
        : `Gives ${whole(firstTake.per[s.id].cash)} at ${firstTake.age}${tookAt.length > 1 ? `, ${whole(tookAt[tookAt.length - 1].per[s.id].cash)} at ${tookAt[tookAt.length - 1].age}` : ''}${s.kind === 'pot' && s.method === 'phased' ? ', a quarter of each tax-free' : s.kind === 'pot' ? '' : ', tax-free'}. ${s.runsOut ? `<b>Runs out at ${s.runsOut}.</b>` : `${whole(s.bal)} left at ${T.untilAge}.`}`;
      const charge = s.charges ? ` Charges about ${whole(T.rows[0]?.charges[s.id] || 0)} in the first year, ${whole(s.charges)} in all.` : '';
      return `<details class="card tg-src${s.use === 'off' ? ' off' : ''}" data-src="${s.id}" data-fold="src:${s.id}" ${isOpen('src:' + s.id, s.use !== 'off') ? 'open' : ''}>
        <summary><span class="tg-name"><b>${esc(s.a.name)}</b><small>${s.kind === 'pot' ? 'Pension pot' : 'Account'} · ${whole(s.start)} at ${T.fromAge}${s.lump ? ` · ${whole(s.lump)} tax-free at the start` : ''}</small></span>
          <span class="tg-use">${USES[s.use]}${s.use === 'fixed' ? `<small>${whole(s.amount)} a year</small>` : ''}</span></summary>
        <div class="tg-body">
          <p class="small">${result}${charge}</p>
          ${s.use !== 'off' && bal.some((v) => v) ? `<div class="tg-spark" aria-label="What's left each year">${api.chart((h) => sparkline(h, bal, { color: series.find((p) => p.id === s.id)?.color || 'var(--pos)', height: 40 }))}<small>What's left, ${T.fromAge} to ${T.untilAge}</small></div>` : ''}
          <div class="tg-ctl">
            <label><span>Use it to</span><select data-on="change" data-act="tgUse" data-id="${s.id}">${Object.entries(USES).map(([k, v]) => `<option value="${k}" ${s.use === k ? 'selected' : ''}>${v}</option>`).join('')}</select></label>
            ${s.use === 'fixed' ? `<label><span>A year (today's money)</span><input inputmode="decimal" data-on="change" data-act="tgAmount" data-id="${s.id}" value="${Math.round(s.amount / 100) || ''}" placeholder="£"></label>` : ''}
            ${s.kind === 'pot' && s.use !== 'off' ? `<label class="wide-ctl"><span>How</span><select data-on="change" data-act="tgMethod" data-id="${s.id}">${Object.entries(METHODS).map(([k, v]) => `<option value="${k}" ${s.method === k ? 'selected' : ''}>${v}</option>`).join('')}</select></label>` : ''}
            ${s.use !== 'off' ? `<label><span>From age</span><input class="narrow" inputmode="numeric" data-on="change" data-act="tgFromAge" data-id="${s.id}" value="${s.fromAge ?? ''}" placeholder="${T.fromAge}"></label>
            <label><span>Until age</span><input class="narrow" inputmode="numeric" data-on="change" data-act="tgToAge" data-id="${s.id}" value="${s.toAge ?? ''}" placeholder="${T.untilAge}"></label>` : ''}
          </div>
          <details class="tg-more" data-fold="more:${s.id}" ${isOpen('more:' + s.id, false) ? 'open' : ''}><summary>Growth ${s.growth}% a year · charges ${s.charge || 0}%${s.charge2 != null && s.chargeFrom ? `, ${s.charge2}% from ${fmtDate(s.chargeFrom)}` : ''}</summary><div class="tg-ctl">
            <label><span>Growth % a year</span><input class="narrow" inputmode="decimal" data-on="change" data-act="tgGrowth" data-id="${s.id}" data-pot="${s.kind === 'pot' ? 1 : ''}" value="${s.growth}"></label>
            <label><span>Charges % a year</span><input class="narrow" inputmode="decimal" data-on="change" data-act="tgCharge" data-id="${s.id}" data-pot="${s.kind === 'pot' ? 1 : ''}" value="${pctVal(s.charge)}"></label>
            <label><span>Charges change to %</span><input class="narrow" inputmode="decimal" data-on="change" data-act="tgCharge2" data-id="${s.id}" data-pot="${s.kind === 'pot' ? 1 : ''}" value="${pctVal(s.charge2)}" placeholder="—"></label>
            <label><span>from</span><input type="date" data-on="change" data-act="tgChargeFrom" data-id="${s.id}" data-pot="${s.kind === 'pot' ? 1 : ''}" value="${s.chargeFrom || ''}"></label>
          </div></details>
          ${s.use === 'fill' ? `<div class="btn-row tg-order"><span class="small">Order ${i + 1} of ${n}</span><button data-act="tgMove" data-id="${s.id}" data-v="-1" ${i ? '' : 'disabled'} aria-label="Use sooner">↑ Sooner</button><button data-act="tgMove" data-id="${s.id}" data-v="1" ${i < n - 1 ? '' : 'disabled'} aria-label="Use later">↓ Later</button></div>` : ''}
        </div></details>`;
    };
    const cols = live.filter((p) => p.id !== 'db' && p.id !== 'state');
    const table = `<details class="card" data-fold="table" ${isOpen('table', false) ? 'open' : ''}><summary><b>Year by year</b> <small>before tax, a year, today's money</small></summary><div class="table-wrap"><table class="cost-proj tg-table"><thead><tr><th>Age</th><th>Guaranteed</th>${cols.map((p) => `<th>${esc(p.name)}</th>`).join('')}<th>Tax-free</th><th>Tax</th><th>After tax</th><th>vs target</th></tr></thead>
      <tbody>${T.rows.map((r) => `<tr><td>${r.age}</td><td>${whole(r.state + r.db)}</td>${cols.map((p) => `<td>${r.per[p.id] ? whole(r.per[p.id].cash) : '—'}</td>`).join('')}<td>${whole(Object.values(r.per).reduce((t, x) => t + x.free, 0))}</td><td>${whole(r.tax)}</td><td>${whole(r.net)}</td><td class="${r.gap > 1200 ? 'neg' : ''}">${r.gap > 1200 ? '−' + whole(r.gap) : r.extra > 1200 ? '+' + whole(r.extra) : '✓'}</td></tr>`).join('')}</tbody></table></div></details>`;
    return `${head}
      <section class="card tg-head">
        <label class="tg-target"><span>Each month after tax</span><span class="tg-amt">£<input inputmode="decimal" data-on="change" data-act="tgMonthly" value="${Math.round(c.monthly / 100)}" aria-label="Target each month after tax"></span></label>
        <p class="small">In today's money, so it rises with inflation (${T.plan.inflation}% a year). From age <input class="narrow" inputmode="numeric" data-on="change" data-act="tgStart" value="${T.fromAge}" aria-label="Start age"> to ${T.untilAge}. When the State Pension starts, your pots and accounts pay that much less.</p>
        ${status}
        <div class="stat-row"><div><span>Tax in the first year</span><b>${whole(first?.tax || 0)}</b></div><div><span>Charges in all</span><b>${whole(T.charges)}</b></div><div><span>Left at ${T.untilAge}</span><b>${whole(T.left)}</b></div></div>
      </section>
      <section class="card"><h2>Each month, after tax</h2>${chart}
        <ul class="pot-key">${live.map((p) => { const r = T.rows.find((x) => (x.after[p.id] || 0) > 0); return `<li><i style="background:${p.color}"></i><span>${esc(p.name)}<small> from ${r.age}</small></span><b>${whole(r.after[p.id] / 12)}</b></li>`; }).join('')}<li><i class="tg-dash"></i><span>Target</span><b>${whole(T.target / 12)}</b></li></ul>
        <p class="foot">Amounts are a month after tax in the first year each one pays. Tap a bar to see that year. Tax is shared between the parts in proportion to their taxed amounts.</p></section>
      ${gtd ? `<section class="card"><h2>Guaranteed income</h2><ul class="tg-gtd">${gtd}</ul><p class="foot">Final salary pensions have no charges you pay. Change these on each pension.</p></section>` : ''}
      <div class="group-head"><h2>Topping up</h2><span>in this order</span></div>
      <p class="pad small">“Fill the gap” takes just enough each year, in the order below. “A set amount” takes that much every year, before the gap is filled.</p>
      ${T.srcs.map(srcCard).join('')}
      ${table}
      <p class="foot pad">A guide in today's money, using this year's tax bands and allowances. Tax-free cash is limited to what's left of your lump sum allowance. Not advice.</p>`;
  };

  actions.tgMonthly = (el) => { const v = parseMoney(el.value); if (v > 0) save({ monthly: v }); else api.render(); };
  actions.tgStart = (el) => { const v = parseInt(el.value, 10); save({ fromAge: v > 0 && v < 100 ? v : null }); };
  actions.tgUse = (el) => { const o = opened(); o['src:' + el.dataset.id] = true; sessionStorage.setItem('tgOpen', JSON.stringify(o)); saveSrc(el.dataset.id, { use: el.value }); };
  actions.tgAmount = (el) => saveSrc(el.dataset.id, { amount: Math.max(0, parseMoney(el.value) || 0) });
  actions.tgMethod = (el) => saveSrc(el.dataset.id, { method: el.value });
  const age = (v) => { const n = parseInt(v, 10); return n > 0 && n < 120 ? n : null; };
  actions.tgFromAge = (el) => saveSrc(el.dataset.id, { fromAge: age(el.value) });
  actions.tgToAge = (el) => saveSrc(el.dataset.id, { toAge: age(el.value) });
  const pc = (v) => (String(v).trim() === '' ? '' : String(parseFloat(v) || 0));
  // a pot's growth and charges belong to the pension itself; an account's to this plan
  const field = (key, val) => (el) => (el.dataset.pot ? setPen(el.dataset.id, { [key]: val(el.value) }) : saveSrc(el.dataset.id, { [key]: val(el.value) }));
  actions.tgGrowth = field('growth', pc);
  actions.tgCharge = field('charge', pc);
  actions.tgCharge2 = field('charge2', pc);
  actions.tgChargeFrom = field('chargeFrom', (v) => v || '');
  actions.tgMove = (el) => {
    const T = targetPlan(L(), todayISO(), dobOf());
    const ids = T.srcs.map((s) => s.id), i = ids.indexOf(el.dataset.id), j = i + +el.dataset.v;
    if (i < 0 || j < 0 || j >= ids.length) return;
    [ids[i], ids[j]] = [ids[j], ids[i]];
    save({ order: ids });
  };
}
