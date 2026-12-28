// Pensions › Income › Income target: take a % of each pot or account a year, and see the income
// after tax against a monthly target, and how each pot grows, in the pounds of each year.
import { fmt, fmtDate, todayISO, parseMoney } from './ledger.js';
import { targetPlan, targetSettings } from './target.js';
import { stackedBars, multiLine } from './charts.js';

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
  const opened = () => { try { return JSON.parse(sessionStorage.getItem('tgOpen') || '{}'); } catch { return {}; } };
  document.addEventListener('toggle', (e) => {
    const d = e.target; if (!d.matches?.('details[data-fold]')) return;
    const o = opened(); o[d.dataset.fold] = d.open; sessionStorage.setItem('tgOpen', JSON.stringify(o));
  }, true);
  const isOpen = (k) => !!opened()[k];
  const inToday = () => sessionStorage.getItem('tgMoney') === 'today';

  api.targetCard = () => {
    const dob = dobOf(); if (!dob) return '';
    const T = targetPlan(L(), todayISO(), dob);
    if (T.needDob || !T.rows.length) return '';
    const n = T.srcs.filter((s) => s.pct > 0).length;
    const msg = !n ? 'Choose how much to take from each pot and account each year' : T.firstShort ? `Short from age ${T.firstShort.age}` : `Met every year to ${T.untilAge}`;
    return `<a class="card link-card target-link" href="#/target"><span><b>Income target: ${whole(T.cfg.monthly)} a month after tax</b><small>${msg}. See each pot's income and growth year by year.</small></span><span class="chev">›</span></a>`;
  };

  views.target = () => {
    const l = L(), today = todayISO(), dob = dobOf();
    const head = '<header><a href="#/pensions/income" class="back">‹ Income</a><a class="link" href="#/help/pensions">Help</a></header><h1 class="pad">Income target</h1>';
    if (!dob) return `${head}<section class="card"><p class="small">Add your date of birth on the Pensions tab first.</p></section>`;
    const T = targetPlan(l, today, dob);
    const real = inToday();
    const m = (v, r) => (real ? Math.round(v / r.k) : v); // each year's money, or today's
    const used = T.srcs.filter((s) => s.pct > 0);
    const f = T.rows[0];
    // income, a month after tax, by source, against the target
    // a pot's tax-free quarter is shown as its own part, so you can see it
    const freeOf = (r) => used.filter((s) => s.kind === 'pot').reduce((t, s) => t + (r.per[s.id]?.free || 0), 0);
    const valOf = (r, id) => (id === 'free' ? freeOf(r) : used.find((s) => s.id === id)?.kind === 'pot' ? (r.after[id] || 0) - (r.per[id]?.free || 0) : r.after[id] || 0);
    const parts = [{ id: 'db', name: 'Final salary' }, { id: 'state', name: 'State Pension' }, ...used.map((s) => ({ id: s.id, name: s.kind === 'pot' ? `${s.a.name}, taxed` : s.a.name })), { id: 'free', name: 'Pots, tax-free quarter' }]
      .map((p, i) => ({ ...p, color: COLORS[i % COLORS.length] }))
      .filter((p) => T.rows.some((r) => valOf(r, p.id) > 0));
    const colorOf = (id) => parts.find((p) => p.id === id)?.color || COLORS[(2 + used.findIndex((s) => s.id === id)) % COLORS.length];
    const inc = api.chart((h) => stackedBars(h, T.rows.map((r) => ({ label: String(r.age), tip: `Age ${r.age}, ${r.year}`, parts: parts.map((p) => Math.round(m(valOf(r, p.id), r) / 12)) })), parts,
      { line: { name: 'Target', color: 'var(--ink)', values: T.rows.map((r) => Math.round(m(r.target, r) / 12)) }, height: 210 }));
    const pots = used.length ? api.chart((h) => multiLine(h, T.rows.map((r) => String(r.age)), used.map((s) => ({ name: s.a.name, color: colorOf(s.id), values: T.rows.map((r) => m(r.bal[s.id], r)) })), { tips: T.rows.map((r) => `Age ${r.age}, ${r.year}`), height: 190 })) : '';
    const status = !used.length ? '<p class="small">Set a % a year for at least one pot or account below.</p>'
      : T.firstShort ? `<p class="bill-warn">Short of the target from age ${T.firstShort.age}${T.short.length > 1 ? ` (${T.short.length} years)` : ''}. ${T.hint ? `To meet it at ${f.age} you'd need to take about <b>${T.hint.pct}%</b> a year from ${esc(T.hint.s.a.name)}.` : 'Take more from a pot or account, or lower the target.'}</p>`
        : `<p class="bill-ok">✓ Met every year to ${T.untilAge}${f && f.diff > 1200 ? `, with ${whole(m(f.diff, f) / 12)} a month to spare at ${f.age}` : ''}.</p>`;
    const gtd = [...T.finals.filter((x) => x.amount).map((x) => `${esc(x.a.name)} from ${fmtDate(x.from)}`), ...T.states.filter((x) => x.amount).map((x) => `${esc(x.a.name)} from ${fmtDate(x.from)}`)].join(' · ');
    const card = (s) => {
      const r1 = T.rows.find((r) => r.per[s.id]);
      const ats = [69, 79, T.untilAge - 1].filter((a) => a > T.fromAge).map((a) => T.rows.find((r) => r.age === a)).filter(Boolean)
        .map((r) => `${whole(m(r.bal[s.id], r))} at ${r.age + 1}`);
      const net = s.growth - s.charge;
      const result = !s.pct ? `Worth ${whole(s.start)} at ${T.fromAge}${s.now !== s.start ? ` (${whole(s.now)} now)` : ''}. Not used.`
        : `${r1 ? `At ${r1.age}: <b>${whole(m(r1.per[s.id].cash, r1))} a year</b>${s.kind === 'pot' ? `, ${whole(m(r1.per[s.id].free, r1))} of it tax-free` : ', tax-free'}. ` : ''}Grows ${s.growth}%${s.charge ? ` less ${s.charge}% charges` : ''}, so it ${s.pct < net ? 'keeps growing' : s.pct > net ? 'slowly shrinks' : 'stays about level'}. ${s.runsOut ? `<b>Runs out at ${s.runsOut}.</b>` : `Worth ${ats.join(', ')}.`}`;
      return `<section class="card tg-src${s.pct ? '' : ' off'}" data-src="${s.id}">
        <div class="tg-top"><span class="tg-name"><b>${esc(s.a.name)}</b><small>${s.kind === 'pot' ? 'Pension pot' : 'Account'} · ${whole(s.start)} at ${T.fromAge}</small></span>
          <label class="tg-pct"><input inputmode="decimal" data-on="change" data-act="tgPct" data-id="${s.id}" value="${s.pct || ''}" placeholder="0" aria-label="% a year from ${esc(s.a.name)}">% a year</label></div>
        <p class="small tg-res">${result}</p>
        ${s.kind === 'pot' ? `<label class="tg-tfc"><span>Tax-free part</span><select data-on="change" data-act="tgTfc" data-id="${s.id}"><option value="1" ${s.tfc ? 'selected' : ''}>A quarter of each slice</option><option value="0" ${s.tfc ? '' : 'selected'}>None: already crystallised</option></select></label>
          ${s.pct && s.tfc ? `<p class="foot">${s.tfcEnds != null ? `Your lump sum allowance (${whole(T.tfcAllowance)} left) runs out at ${s.tfcEnds}; after that every slice is taxed.` : `${whole(s.freeTotal)} tax-free in all, from your lump sum allowance of ${whole(T.tfcAllowance)} left.`}</p>` : ''}` : ''}
        <details class="tg-more" data-fold="more:${s.id}" ${isOpen('more:' + s.id) ? 'open' : ''}><summary>Ages, growth and charges</summary><div class="tg-ctl">
          <label><span>From age</span><input inputmode="numeric" data-on="change" data-act="tgFromAge" data-id="${s.id}" value="${s.fromAge ?? ''}" placeholder="${T.fromAge}"></label>
          <label><span>Until age</span><input inputmode="numeric" data-on="change" data-act="tgToAge" data-id="${s.id}" value="${s.toAge ?? ''}" placeholder="${T.untilAge}"></label>
          <label><span>Growth % a year</span><input inputmode="decimal" data-on="change" data-act="tgGrowth" data-id="${s.id}" data-pot="${s.kind === 'pot' ? 1 : ''}" value="${s.growth}"></label>
          <label><span>Charges % a year</span><input inputmode="decimal" data-on="change" data-act="tgCharge" data-id="${s.id}" data-pot="${s.kind === 'pot' ? 1 : ''}" value="${s.charge ?? ''}"></label>
          <label><span>Charges change to %</span><input inputmode="decimal" data-on="change" data-act="tgCharge2" data-id="${s.id}" data-pot="${s.kind === 'pot' ? 1 : ''}" value="${s.charge2 ?? ''}" placeholder="—"></label>
          <label><span>from</span><input type="date" data-on="change" data-act="tgChargeFrom" data-id="${s.id}" data-pot="${s.kind === 'pot' ? 1 : ''}" value="${s.chargeFrom || ''}"></label>
        </div>${s.pct && s.charges ? `<p class="foot">Over the plan: growth ${whole(s.growthTotal)}, charges ${whole(s.charges)}, taken ${whole(s.taken)}, in each year's money.</p>` : ''}</details></section>`;
    };
    const table = `<details class="card" data-fold="table" ${isOpen('table') ? 'open' : ''}><summary><b>Year by year</b> <small>a year, before tax unless shown</small></summary><div class="table-wrap"><table class="cost-proj tg-table">
      <thead><tr><th>Age</th><th>Year</th><th>Guaranteed</th>${used.map((s) => `<th>${esc(s.a.name)}</th>`).join('')}<th>Tax-free</th><th>Taxed</th><th>Tax</th><th>After tax</th><th>Target</th><th>±</th></tr></thead>
      <tbody>${T.rows.map((r) => `<tr><td>${r.age}</td><td>${r.year}</td><td>${whole(m(r.state + r.db, r))}</td>${used.map((s) => `<td>${r.per[s.id] ? whole(m(r.per[s.id].cash, r)) : '—'}</td>`).join('')}<td>${whole(m(Object.values(r.per).reduce((t, x) => t + x.free, 0), r))}</td><td>${whole(m(r.taxable, r))}</td><td>${whole(m(r.tax, r))}</td><td>${whole(m(r.net, r))}</td><td>${whole(m(r.target, r))}</td><td class="${r.diff < -1200 ? 'neg' : 'pos'}">${r.diff < -1200 ? '−' : '+'}${whole(Math.abs(m(r.diff, r)))}</td></tr>`).join('')}</tbody></table></div></details>`;
    return `${head}
      <section class="card tg-head">
        <label class="tg-target"><span>Each month after tax</span><span class="tg-amt">£<input inputmode="decimal" data-on="change" data-act="tgMonthly" value="${Math.round(T.cfg.monthly / 100)}" aria-label="Target each month after tax"></span></label>
        <p class="small">In today's money, rising ${T.inflation}% a year with inflation, from age <input class="narrow" inputmode="numeric" data-on="change" data-act="tgStart" value="${T.fromAge}" aria-label="Start age"> to ${T.untilAge}.${gtd ? ` Guaranteed: ${gtd}.` : ''}</p>
        ${status}
      </section>
      <div class="seg small center-seg"><button class="${real ? '' : 'on'}" data-act="tgMoney" data-v="year">Each year's money</button><button class="${real ? 'on' : ''}" data-act="tgMoney" data-v="today">Today's money</button></div>
      <section class="card"><h2>Income each month, after tax</h2>${inc}
        <ul class="pot-key">${parts.map((p) => { const r = T.rows.find((x) => valOf(x, p.id) > 0); return `<li><i style="background:${p.color}"></i><span>${esc(p.name)}<small> at ${r.age}</small></span><b>${whole(m(valOf(r, p.id), r) / 12)}</b></li>`; }).join('')}${f ? `<li><i class="tg-dash"></i><span>Target<small> at ${f.age}</small></span><b>${whole(m(f.target, f) / 12)}</b></li>` : ''}</ul></section>
      ${pots ? `<section class="card"><h2>What's left in each</h2>${pots}<p class="foot">At the end of each year, after what you take, growth and charges.</p></section>` : ''}
      <div class="group-head"><h2>What you take each year</h2><span>% of its value</span></div>
      <p class="pad small">From a pot, a quarter of each year's slice is tax-free and the rest is taxed with your other income. From an ISA or savings it's all tax-free.</p>
      ${T.srcs.map(card).join('')}
      ${table}
      <p class="foot pad">A guide. Tax uses this year's bands, assumed to rise with prices; tax-free cash stops once the lump sum allowance is used. Not advice.</p>`;
  };

  actions.tgTfc = (el) => setPen(el.dataset.id, { tfc: el.value === '1' });
  actions.tgMoney = (el) => { sessionStorage.setItem('tgMoney', el.dataset.v); api.render(); };
  actions.tgMonthly = (el) => { const v = parseMoney(el.value); if (v > 0) save({ monthly: v }); else api.render(); };
  actions.tgStart = (el) => { const v = parseInt(el.value, 10); save({ fromAge: v > 0 && v < 100 ? v : null }); };
  actions.tgPct = (el) => { const v = parseFloat(String(el.value).replace('%', '')); saveSrc(el.dataset.id, { pct: isFinite(v) && v >= 0 && v <= 100 ? v : 0 }); };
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
}
