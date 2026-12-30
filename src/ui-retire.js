// Retirement planning cards and pension actions used by the Pensions section (ui-pension.js).
import { uid, fmt, fmtDate, todayISO, parseMoney, accountById, currencyOf, taxYearLabel } from './ledger.js';
import { stackedBars } from './charts.js';
import { estimateTax } from './tax.js';
import { statements, kindOf, dbGrowth, ageOn, spaDate } from './pension.js';
import {
  incomePlan, planSettings, taxFreeCash, estate, allowanceSummary, contributionsByYear, projectPot, chargeCost, drawdown, dbAt,
  stateFull, LSA, NRB, RNRB, INCREASE_MODES, increaseLabel, potGrowthRate, tfcValue, takeOf, annuityRate, ANNUITY_TYPES, ANNUITY_RATES_NOTE, compareTake,
} from './retire.js';
import { taxYearOf } from './ledger.js';

const INCOME_COLORS = ['var(--pot-1)', 'var(--pot-3)', 'var(--pot-2)', 'var(--pot-4)'];

export function installRetire(api) {
  const { esc, $, $$, actions } = api;
  const L = () => api.L;
  const whole = (p, cur) => fmt(Math.round((p || 0) / 100) * 100, cur).replace(/\.00$/, '');
  const dobOf = () => L().settings?.dob || null;
  const R = {};
  const openSrc = () => { try { return new Set(JSON.parse(sessionStorage.getItem('srcOpen') || '[]')); } catch { return new Set(); } };
  document.addEventListener('toggle', (e) => {
    const d = e.target; if (!d.matches?.('details.src[data-src]')) return;
    const set = openSrc(); if (d.open) set.add(d.dataset.src); else set.delete(d.dataset.src);
    sessionStorage.setItem('srcOpen', JSON.stringify([...set]));
  }, true);

  // ---------------- overview cards
  R.stateCta = (s) => (s.states.length ? '' : `<section class="card slim cta"><p><b>Add your State Pension</b> so it's part of your retirement income. Get your forecast from gov.uk/check-state-pension.</p><button data-act="stateNew">Add State Pension</button></section>`);

  R.incomeCard = (s) => {
    const l = L(), today = todayISO(), dob = dobOf();
    if (!dob) return '';
    const P0 = incomePlan(l, today, dob);
    const p = P0.plan;
    const nom = p.money === 'nominal';
    // "with inflation" shows each year in the pounds of that year
    const k = (r) => (nom ? r.nominal : 1);
    const P = { ...P0, rows: P0.rows.map((r) => ({ ...r, state: Math.round(r.state * k(r)), db: Math.round(r.db * k(r)), pots: Math.round(r.pots * k(r)), taxFree: Math.round(r.taxFree * k(r)), gross: Math.round(r.gross * k(r)), tax: Math.round(r.tax * k(r)), net: Math.round(r.net * k(r)) })) };
    const moneySeg = `<div class="seg small center-seg"><button class="${nom ? '' : 'on'}" data-act="planMoney" data-v="real">Today's money</button><button class="${nom ? 'on' : ''}" data-act="planMoney" data-v="nominal">With inflation</button></div>`;
    const assumptions = `<button class="assume" data-act="planEdit"><span>Retire at ${p.retireAge} · ${p.growth}% growth · ${p.inflation}% inflation · ${p.lastsBy === 'years' ? `lasting ${p.lastYears} years, to ${p.untilAge}` : `to age ${p.untilAge}`} · tax-free cash ${p.tfc === 'upfront' ? 'as a lump sum at the start' : 'a quarter of each payment, no lump sum'}</span><b>Change</b></button>`;
    if (!P.rows.length) return `<section class="card"><div class="report-head"><h2>Retirement income</h2></div>${assumptions}<p class="small">Add pensions to see your income.</p></section>`;
    const series = [{ name: 'State Pension', color: INCOME_COLORS[0] }, { name: 'Final salary', color: INCOME_COLORS[1] }, { name: 'Pots, taxed', color: INCOME_COLORS[2] }, { name: 'Pots, tax-free', color: INCOME_COLORS[3] }];
    const rows = P.rows.map((r) => ({ label: String(r.age), tip: `Age ${r.age}`, parts: [r.state, r.db, r.pots, r.taxFree] }));
    const used = series.filter((_, k) => P.rows.some((r) => [r.state, r.db, r.pots, r.taxFree][k] > 0));
    const f = P.rows[0];
    // the points where income changes (judged in today's money, so steady inflation isn't a change)
    const idx = [0];
    P0.rows.forEach((r, i) => { if (Math.abs(r.gross - P0.rows[idx[idx.length - 1]].gross) > 50000) idx.push(i); });
    const steps = idx.map((i) => P.rows[i]);
    const sources = [
      ...P.pots.map((x) => ({ from: x.from, html: `<details class="src" data-src="${x.a.id}" ${openSrc().has(x.a.id) ? 'open' : ''}><summary><span class="src-name"><b>${esc(x.a.name)}</b><small>from ${fmtDate(x.from)} (age ${ageOn(dob, x.from)})</small></span><span class="src-amt">${whole(x.perYear)}<small>${x.take.mode === 'annuity' ? 'a year for life' : x.take.phases?.length || x.take.mode === 'mix' ? 'a year at first' : `a year to ${p.untilAge}`}</small></span></summary>
        <div class="src-body">
          <p>Worth ${whole(x.p.now)} now${x.p.monthly ? `, ${whole(x.p.monthly)} a month going in` : ', nothing more going in'}. Growing ${x.p.growth}% a year${x.p.charge ? `, less ${x.p.charge}% charges` : ''}, which is ${(x.r * 100).toFixed(1)}% after inflation: about <b>${whole(x.atStart)}</b> by then in today's money.</p>
          <p>${x.lump ? `${whole(x.lump)} tax-free at the start. ` : ''}<b>How you'll take it:</b> ${esc(x.label)}.${x.sim.boughtAt != null ? ` The annuity pays about ${whole(x.sim.annual)} a year from ${x.sim.boughtAt} for life, at ${x.sim.rate}% of what it costs.` : ''}${x.sim.runsOut ? ` <b class="neg">The pot runs out at ${x.sim.runsOut}.</b>` : x.sim.left > 100000 ? ` About ${whole(x.sim.left)} is left at ${p.untilAge}.` : ''}</p>
          <div class="btn-row"><button data-act="takeEdit" data-id="${x.a.id}">Change how</button><button class="link" data-act="takeCompare" data-id="${x.a.id}">Compare options</button></div>
          <div class="src-ctl"><label><span>Take from</span><input type="date" data-on="change" data-act="potTake" data-id="${x.a.id}" value="${x.from}"></label>
          <label><span>Growth %</span><input class="narrow" inputmode="decimal" data-on="change" data-act="potGrowth" data-id="${x.a.id}" value="${esc(x.a.pension?.growth ?? '')}" placeholder="${p.growth}"></label>
          <label class="check"><input type="checkbox" data-on="change" data-act="potTfc" data-id="${x.a.id}" ${x.tfcOn ? 'checked' : ''}> Take tax-free cash</label></div></div></details>` })),
      ...P.finals.filter((x) => x.amount).map((x) => ({ from: x.from || '9999', html: `<details class="src" data-src="${x.a.id}" ${openSrc().has(x.a.id) ? 'open' : ''}><summary><span class="src-name"><b>${esc(x.a.name)}</b><small>from ${x.from ? fmtDate(x.from) : 'normal date'}</small></span><span class="src-amt">${whole(x.amount)}<small>a year for life</small></span></summary>
        <div class="src-body"><p>Paid by the scheme for life${x.factor && Math.abs(x.factor - 1) > 0.001 ? `, ${x.factor < 1 ? 'cut' : 'increased'} for taking it ${x.factor < 1 ? 'early' : 'late'}` : ''}${x.lump ? `, with a ${whole(x.lump)} lump sum` : ''}, rising ${increaseLabel(x.a)}${x.inc < p.inflation ? `, so in today's money it falls about ${(p.inflation - x.inc).toFixed(1)}% a year` : ''}. To take it at another age, change it in the scheme's Edit.</p><div class="src-ctl"><label><span>Increases</span><select data-on="change" data-act="penInc" data-id="${x.a.id}">${Object.entries(INCREASE_MODES).map(([m, t]) => `<option value="${m}" ${(x.a.pension?.incMode || 'cpi') === m ? 'selected' : ''}>${t}</option>`).join('')}</select></label>${['capped', 'fixed'].includes(x.a.pension?.incMode) ? `<label><span>${x.a.pension.incMode === 'capped' ? 'Cap' : 'Rate'} %</span><input class="narrow" inputmode="decimal" data-on="change" data-act="penIncRate" data-id="${x.a.id}" value="${esc(x.a.pension?.incRate ?? '')}" placeholder="${x.a.pension.incMode === 'capped' ? 5 : 3}"></label>` : ''}</div></div></details>` })),
      ...P.states.map((x) => ({ from: x.from || '9999', html: `<details class="src" data-src="${x.a.id}" ${openSrc().has(x.a.id) ? 'open' : ''}><summary><span class="src-name"><b>State Pension</b><small>from ${x.from ? fmtDate(x.from) : 'State Pension age'}</small></span><span class="src-amt">${whole(x.amount)}<small>a year for life</small></span></summary>
        <div class="src-body"><p>${x.amount ? 'From your latest forecast.' : 'Add your forecast from gov.uk/check-state-pension.'} Rises each April, here ${increaseLabel(x.a)}. The triple lock gives at least inflation until April 2030; after that the government plans to link it to earnings.</p><div class="src-ctl"><label><span>Increases</span><select data-on="change" data-act="penInc" data-id="${x.a.id}">${Object.entries(INCREASE_MODES).map(([m, t]) => `<option value="${m}" ${(x.a.pension?.incMode || 'cpi') === m ? 'selected' : ''}>${t}</option>`).join('')}</select></label>${['capped', 'fixed'].includes(x.a.pension?.incMode) ? `<label><span>${x.a.pension.incMode === 'capped' ? 'Cap' : 'Rate'} %</span><input class="narrow" inputmode="decimal" data-on="change" data-act="penIncRate" data-id="${x.a.id}" value="${esc(x.a.pension?.incRate ?? '')}" placeholder="${x.a.pension.incMode === 'capped' ? 5 : 3}"></label>` : ''}</div></div></details>` })),
    ].sort((a, b) => a.from.localeCompare(b.from));
    return `<section class="card"><div class="report-head"><h2>Retirement income</h2></div>
      ${assumptions}
      ${moneySeg}
      ${P0.runsOut.length ? `<p class="notice-inline">${P0.runsOut.map((x) => `${esc(x.a.name)} runs out at ${x.age}`).join('; ')}. Income from it stops then; change how you take it under Where it comes from.</p>` : ''}
      ${(() => { const u = P0.tfcUse, pa = estimateTax(taxYearOf(today), { other: 0, scot: !!L().settings?.scottish }).personalAllowance; return p.tfc === 'each' && u.perYear ? `<p class="small tf-line">Tax-free each year: your ${whole(pa)} personal allowance <b>plus</b> about ${whole(u.perYear)} from your pots (a quarter of each payment)${u.toAge != null ? `, until ${u.toAge}` : ''}.</p>` : `<p class="small tf-line">Tax-free cash taken as a lump sum of ${whole(u.lumps)}; after that only your ${whole(pa)} personal allowance is tax-free. <button class="link" data-act="tfcMode" data-v="each">Take no lump sum instead</button></p>`; })()}
      <ul class="income-steps">${steps.slice(0, 3).map((r) => `<li><span>From age ${r.age}</span><b>${whole(r.gross)}</b><small>a year, ${whole(r.net)} after tax</small></li>`).join('')}</ul>
      ${api.chart((h) => stackedBars(h, rows, series, { line: { name: 'After tax', color: 'var(--ink)', values: P.rows.map((r) => r.net) }, height: 190 }))}
      <ul class="pot-key inline">${used.map((x) => `<li><i style="background:${x.color}"></i><span>${x.name}</span></li>`).join('')}<li><i class="dash"></i><span>After tax</span></li></ul>
      <p class="foot">${nom ? `In the pounds of each year, with prices rising ${p.inflation}% a year.` : "In today's money: what each year's income would buy now. A pension that rises with inflation stays level; one with a cap below inflation slopes down."} A guide only: investments can fall as well as rise.</p></section>
    <section class="card"><div class="report-head"><h2>Where it comes from</h2></div><p class="small">Tap one to see how it's worked out, or to change when you take it.</p>
      <div class="srcs">${sources.map((x) => x.html).join('')}</div>
      <details class="yby"><summary>Year by year</summary><div class="tbl-wrap"><table class="tbl pen-tbl"><thead><tr><th>Age</th><th>State</th><th>Final sal.</th><th>Pots</th><th>Tax-free</th><th>Tax</th><th>Tax saved</th><th>After tax</th></tr></thead><tbody>
        ${P.rows.map((r) => `<tr><td>${r.age}</td><td>${whole(r.state)}</td><td>${whole(r.db)}</td><td>${whole(r.pots + r.taxFree)}</td><td>${whole(r.taxFree + (r.lump || 0))}${r.lump ? '*' : ''}</td><td>${whole(r.tax)}</td><td>${r.taxSaved ? whole(r.taxSaved) : '—'}</td><td>${whole(r.net)}</td></tr>`).join('')}</tbody></table></div>
        <p class="foot">Tax-free: the part of pot payments that isn't taxed. Tax saved: the income tax you'd pay that year if that part were taxed too. * includes a tax-free lump sum that year. Your personal allowance is taken off before tax is worked out.</p></details>
      <p class="foot">Growth is after each pot's charges and inflation. Final salary and State Pension are assumed to keep up with prices. Tax uses this year's rates for England, Wales and Northern Ireland.</p></section>`;
  };
  actions.planEdit = () => {
    const p = planSettings(L());
    const w = api.modal('Retirement income assumptions', `<form class="form">
      <label><span>Retire at age</span><input name="retireAge" inputmode="numeric" value="${p.retireAge}"></label>
      <fieldset class="basis"><legend>Money to last</legend><div class="seg"><label><input type="radio" name="lastsBy" value="age" ${p.lastsBy !== 'years' ? 'checked' : ''}><span>Until an age</span></label><label><input type="radio" name="lastsBy" value="years" ${p.lastsBy === 'years' ? 'checked' : ''}><span>A number of years</span></label></div></fieldset>
      <div class="two"><label class="lb-age"><span>Until age</span><input name="untilAge" inputmode="numeric" value="${p.lastsBy === 'years' ? (L().settings?.penPlan?.untilAge ?? 95) : p.untilAge}"></label>
        <label class="lb-years"><span>Years from retirement</span><select name="lastYears">${[20, 25, 30, 35, 40, 45].map((y) => `<option value="${y}" ${+p.lastYears === y ? 'selected' : ''}>${y} years</option>`).join('')}${[20, 25, 30, 35, 40, 45].includes(+p.lastYears) ? '' : `<option value="${p.lastYears}" selected>${p.lastYears} years</option>`}</select></label></div>
      <p class="hint lb-note"></p>
      <p class="hint">Pots with their own “take from” date use that instead of the retirement age.</p>
      <div class="two"><label><span>Growth a year %</span><input name="growth" inputmode="decimal" value="${p.growth}"></label><label><span>Inflation a year %</span><input name="inflation" inputmode="decimal" value="${p.inflation}"></label></div>
      <p class="hint">Growth is before each pot's charges, which are taken off separately.</p>
      <fieldset class="basis"><legend>Tax-free cash from pots</legend><div class="seg"><label><input type="radio" name="tfc" value="upfront" ${p.tfc === 'upfront' ? 'checked' : ''}><span>A lump sum at the start</span></label><label><input type="radio" name="tfc" value="each" ${p.tfc === 'each' ? 'checked' : ''}><span>No lump sum: a quarter of each payment tax-free</span></label></div></fieldset>
      <p class="hint">Either way the tax-free part is a quarter of each pot, up to ${whole(LSA)} in all. With no lump sum, a quarter of every withdrawal is tax-free on top of your personal allowance, until the allowance is used up.</p>
      <p class="hint">You can turn tax-free cash off for a single pot under Where it comes from, or in the pot's Edit.</p>
      <div class="buttons"><button class="primary">Save</button></div></form>`);
    const form = $('form', w);
    const lb = () => {
      const yrs = form.lastsBy.value === 'years';
      $('.lb-age', form).style.display = yrs ? 'none' : ''; $('.lb-years', form).style.display = yrs ? '' : 'none';
      const ra = parseFloat(form.retireAge.value) || p.retireAge;
      $('.lb-note', form).textContent = yrs ? `Retiring at ${ra}, that's to age ${Math.round(ra + (+form.lastYears.value))}.` : `From age ${ra}, that's ${Math.max(0, Math.round((parseFloat(form.untilAge.value) || 0) - ra))} years.`;
    };
    form.addEventListener('input', lb); form.addEventListener('change', lb); lb();
    form.addEventListener('submit', (e) => {
      e.preventDefault();
      const n = (k, lo, hi, d) => { const v = parseFloat(form[k].value); return isFinite(v) ? Math.min(hi, Math.max(lo, v)) : d; };
      const saved = L().settings?.penPlan || {};
      api.store.apply({ type: 'setSettings', settings: { penPlan: { ...saved, retireAge: n('retireAge', 40, 85, p.retireAge), lastsBy: form.lastsBy.value, lastYears: +form.lastYears.value, untilAge: form.lastsBy.value === 'years' ? (saved.untilAge ?? 95) : n('untilAge', 60, 110, p.untilAge), growth: n('growth', -5, 15, p.growth), inflation: n('inflation', 0, 15, p.inflation), tfc: form.tfc.value } } });
      api.closeModal();
    });
  };
  // ---------------- how a pot is taken: drawdown, annuity or both, with drawdown phases
  actions.takeEdit = (el) => {
    const l = L(), a = accountById(l, el.dataset.id), dob = dobOf(), plan = planSettings(l);
    const t = takeOf(a);
    const P = incomePlan(l, todayISO(), dob); const x = P.pots?.find((q) => q.a.id === a.id);
    const startAge = x ? ageOn(dob, x.from) : plan.retireAge;
    const phaseRow = (ph, i) => `<div class="ph-row" data-i="${i}"><label><span>From age</span><input inputmode="numeric" name="pf" value="${ph.from ?? ''}"></label><label><span>To age</span><input inputmode="numeric" name="pt" value="${ph.to ?? ''}"></label>
      <label><span>Take</span><select name="pk"><option value="pct" ${ph.kind !== 'amount' ? 'selected' : ''}>% of the pot a year</option><option value="amount" ${ph.kind === 'amount' ? 'selected' : ''}>£ a year</option></select></label>
      <label><span>${ph.kind === 'amount' ? '£' : '%'}</span><input inputmode="decimal" name="pv" value="${ph.kind === 'amount' ? (ph.value / 100 || '') : (ph.value ?? '')}"></label><button type="button" class="link neg" data-delph aria-label="Remove this phase">Remove</button></div>`;
    const w = api.modal(`How to take ${a.name}`, `<form class="form take-form">
      <fieldset class="basis"><legend>Take it as</legend><div class="seg"><label><input type="radio" name="mode" value="drawdown" ${t.mode === 'drawdown' ? 'checked' : ''}><span>Drawdown</span></label><label><input type="radio" name="mode" value="annuity" ${t.mode === 'annuity' ? 'checked' : ''}><span>Annuity</span></label><label><input type="radio" name="mode" value="mix" ${t.mode === 'mix' ? 'checked' : ''}><span>Both</span></label></div></fieldset>
      <p class="hint tk-what"></p>
      <div class="tk-ann"><h3 class="sub">Annuity</h3>
        <div class="two"><label class="tk-pct"><span>Share of the pot</span><span class="wf-in"><input inputmode="numeric" name="annuityPct" value="${t.annuityPct}">%</span></label><label><span>Buy at age</span><input inputmode="numeric" name="annuityAge" value="${t.annuityAge ?? startAge}"></label></div>
        <label><span>Type</span><select name="annuityType">${Object.entries(ANNUITY_TYPES).map(([k, v]) => `<option value="${k}" ${t.annuityType === k ? 'selected' : ''}>${v}</option>`).join('')}</select></label>
        <label><span>Annuity rate a year, per £100</span><span class="wf-in"><input inputmode="decimal" name="annuityRate" value="${t.annuityRate ?? ''}" placeholder="">%</span></label>
        <p class="hint tk-rate"></p></div>
      <div class="tk-dd"><h3 class="sub">Drawdown phases</h3>
        <p class="hint">Take a set amount or percentage for a few years, for example 6% a year from 60 to 67 to bridge the gap before the State Pension. Outside the phases, what's left is spread evenly until ${plan.untilAge}.</p>
        <div class="phases">${(t.phases || []).map(phaseRow).join('')}</div>
        <button type="button" class="link" data-addph>＋ Add a phase</button></div>
      <div class="buttons"><button type="button" data-cmp>Compare options</button><button class="primary">Save</button></div></form>`);
    const form = $('form', w);
    const sync = () => {
      const m = form.mode.value;
      $('.tk-ann', form).style.display = m === 'drawdown' ? 'none' : '';
      $('.tk-dd', form).style.display = m === 'annuity' ? 'none' : '';
      $('.tk-pct', form).style.display = m === 'mix' ? '' : 'none';
      const age = parseInt(form.annuityAge.value, 10) || startAge;
      const typical = annuityRate(age, form.annuityType.value);
      form.annuityRate.placeholder = typical;
      $('.tk-rate', form).textContent = `Leave blank to use ${typical}% at ${age}, ${ANNUITY_RATES_NOTE}. Get real quotes before buying: rates change, and are higher with some health conditions.`;
      $('.tk-what', form).textContent = m === 'drawdown' ? 'The pot stays invested and you take money out as you choose. It can run out, and what is left can pass on when you die.'
        : m === 'annuity' ? 'The pot buys an income guaranteed for life. Once bought it can\'t be changed, and it usually stops when you die.'
        : 'Part of the pot buys a guaranteed income for life; the rest stays invested for drawdown.';
      $$('.ph-row', form).forEach((r) => { r.querySelector('label:nth-child(4) span').textContent = r.querySelector('[name=pk]').value === 'amount' ? '£' : '%'; });
    };
    form.addEventListener('change', sync); form.addEventListener('input', sync); sync();
    $('[data-addph]', form).addEventListener('click', () => { const n = $$('.ph-row', form).length; $('.phases', form).insertAdjacentHTML('beforeend', phaseRow({ from: startAge, to: 67, kind: 'pct', value: 6 }, n)); sync(); });
    form.addEventListener('click', (e) => { if (e.target.closest('[data-delph]')) { e.target.closest('.ph-row').remove(); } });
    const read = () => ({
      mode: form.mode.value,
      annuityPct: Math.min(100, Math.max(0, parseFloat(form.annuityPct.value) || 0)),
      annuityAge: parseInt(form.annuityAge.value, 10) || null,
      annuityType: form.annuityType.value,
      annuityRate: parseFloat(form.annuityRate.value) || null,
      phases: $$('.ph-row', form).map((r) => { const kind = r.querySelector('[name=pk]').value, v = parseFloat(r.querySelector('[name=pv]').value) || 0; return { from: parseInt(r.querySelector('[name=pf]').value, 10), to: parseInt(r.querySelector('[name=pt]').value, 10), kind, value: kind === 'amount' ? Math.round(v * 100) : v }; })
        .filter((ph) => ph.from && ph.to > ph.from && ph.value > 0).sort((x1, x2) => x1.from - x2.from),
    });
    $('[data-cmp]', form).addEventListener('click', () => { const tk = read(); api.closeModal(); showCompare(a.id, tk); });
    form.addEventListener('submit', (e) => { e.preventDefault(); setPen(a.id, { take: read() }); api.closeModal(); api.toast('Saved'); });
  };
  actions.takeCompare = (el) => showCompare(el.dataset.id);
  function showCompare(id, draft) {
    const l = L(), dob = dobOf();
    const C = compareTake(l, todayISO(), dob, id, draft);
    if (!C) { api.toast('Add your date of birth first'); return; }
    // ranked by what this pot gives you after the tax it causes, to the end of the plan
    const plan = planSettings(l);
    const ranked = C.rows.map((r, i) => ({ ...r, i })).sort((x, y) => y.potNet - x.potNet);
    const top = ranked[0], mine = ranked.find((r) => r.mine) || ranked[0];
    const leastTax = [...ranked].sort((x, y) => x.taxRate - y.taxRate)[0], mostLeft = [...ranked].sort((x, y) => y.left - x.left)[0];
    const years = Math.max(1, C.untilAge - C.startAge);
    const badge = (r) => [r === top ? '<i class="rk-b best">Most for you</i>' : '', r === leastTax ? '<i class="rk-b">Least tax</i>' : '', r === mostLeft && r.left > 0 ? '<i class="rk-b">Most left to pass on</i>' : '', r.mine ? `<i class="rk-b mine">${draft ? 'Your changes' : 'Your plan'}</i>` : ''].join('');
    // why the top option comes out best, in plain words
    const why = [];
    if (top.take.mode === 'annuity' || top.take.mode === 'mix') {
      why.push(`At ${top.rate}% a year, the annuity pays more than the pot can safely give through drawdown at ${plan.growth}% growth, and it carries on for life however long you live.`);
      if (top.take.annuityType === 'level') {
        const rising = ranked.find((r) => r.take.mode === 'annuity' && r.take.annuityType === 'rpi');
        const cross = rising && Object.keys(rising.sim.ann).map(Number).sort((m, n) => m - n).find((g) => (rising.sim.ann[g] || 0) > (top.sim.ann[g] || 0));
        if (cross) why.push(`Being level, it buys less each year as prices rise. An annuity that rises with inflation starts lower and pays more each year from age ${cross}; level still comes out ahead by ${C.untilAge}, but rising would pull ahead if you live longer.`);
      }
    } else {
      why.push(`Keeping the pot invested at ${plan.growth}% growth pays more over the plan than an annuity at today's rates${top.left > 0 ? `, and leaves ${whole(top.left)} to pass on` : ''}.`);
    }
    if (leastTax !== top && leastTax.taxRate < top.taxRate - 0.003) why.push(`${leastTax.name} pays the least tax (${Math.round(leastTax.taxRate * 100)}% of what the pot pays, against ${Math.round(top.taxRate * 100)}%), because it takes more in the years before your State Pension, when your other income is lower, but it gives less overall.`);
    const lead = `<b>${esc(top.name)}</b> gives you the most from this pot: about <b>${whole(top.potNet)}</b> after tax by age ${C.untilAge}, an average of ${whole(Math.round(top.potNet / years))} a year.${top === mine ? ` That's ${draft ? 'your changes' : 'your current plan'}.` : ` That's ${whole(top.potNet - mine.potNet)} more than ${draft ? 'your changes' : 'your current plan'} (${esc(mine.label.charAt(0).toLowerCase() + mine.label.slice(1))}).`}`;
    const w = api.modal(`Ways to take ${C.a.name}`, `<div class="form cmp">
      <div class="cmp-story"><p>${lead}</p>${why.map((x) => `<p>${x}</p>`).join('')}<p class="small">The catch with annuities: once bought they can't be changed, and they usually leave nothing to pass on. Drawdown stays flexible, but it can run out if markets do badly or you live longer than planned.</p></div>
      <details class="cmp-help"><summary>What the numbers mean</summary><ul>
        <li><b>After tax, in all</b>: everything this pot pays you to age ${C.untilAge}, including tax-free cash, less the extra income tax you pay because of it. In today's money.</li>
        <li><b>Tax, in all</b>: that extra income tax, on top of the tax on your State Pension and other pensions, and what share of the pot's income it is.</li>
        <li><b>Left at ${C.untilAge}</b>: what's still in the pot at the end of your plan, which could pass to your family. An annuity leaves nothing.</li>
        <li><b>This pot at ${C.ages[0]}</b> and so on: what the pot pays you in that year, before tax.</li>
        <li>Options are ranked by <b>After tax, in all</b>. The best is in green.</li></ul></details>
      <ol class="cmp-list">${ranked.map((r, k) => `<li class="${r === top ? 'best' : ''} ${r.mine ? 'mine' : ''}"><div class="cmp-h"><span class="rk">${k + 1}</span><span class="cmp-t"><b>${esc(r.name)}</b><small>${esc(r.label)}${r.runsOut ? ` · <span class="neg">runs out at ${r.runsOut}</span>` : ''}</small><span class="rk-bs">${badge(r)}</span></span>${!r.mine ? `<button class="link" data-use="${r.i}">Use this</button>` : ''}</div>
        <div class="cmp-key"><span><small>After tax, in all</small><b>${whole(r.potNet)}</b>${r !== top ? `<small class="neg">${whole(r.potNet - top.potNet)}</small>` : '<small>best</small>'}</span><span><small>Tax, in all</small><b>${whole(r.potTax)}</b><small>${Math.round(r.taxRate * 100)}% of its income</small></span><span><small>Left at ${C.untilAge}</small><b>${r.left ? whole(r.left) : '—'}</b><small>&nbsp;</small></span></div>
        <div class="cmp-figs">${C.ages.map((g, j) => `<span><small>This pot at ${g}</small><b>${whole(r.income[j])}</b></span>`).join('')}</div></li>`).join('')}</ol>
      <p class="foot">Annuity rates are ${ANNUITY_RATES_NOTE}. Drawdown assumes your growth and inflation figures every year; real returns go up and down, and a pot can run out sooner. An annuity gives certainty for life but nothing to pass on unless you choose a guarantee or joint life. A guide to compare, not advice: Pension Wise (free, from MoneyHelper) can talk it through.</p></div>`);
    $$('[data-use]', w).forEach((btn) => btn.addEventListener('click', () => { const r = C.rows[+btn.dataset.use]; setPen(id, { take: r.take }); api.closeModal(); api.toast(`Using: ${r.name}`); }));
  }
  const setPen = (id, patch) => { const a = accountById(L(), id); if (a) api.store.apply({ type: 'upsertAccount', account: { ...a, pension: { ...a.pension, ...patch } } }); };
  actions.planMoney = (el) => api.store.apply({ type: 'setSettings', settings: { penPlan: { ...planSettings(L()), money: el.dataset.v } } });
  actions.potGrowth = (el) => setPen(el.dataset.id, { growth: el.value.trim() === '' ? '' : String(parseFloat(el.value) || 0) });
  actions.penInc = (el) => setPen(el.dataset.id, { incMode: el.value });
  actions.penIncRate = (el) => setPen(el.dataset.id, { incRate: el.value.trim() === '' ? '' : String(parseFloat(el.value) || 0) });
  actions.potTfc = (el) => { const a = accountById(L(), el.dataset.id); if (a) api.store.apply({ type: 'upsertAccount', account: { ...a, pension: { ...a.pension, tfc: el.checked } } }); };
  actions.planSet = (el) => {
    const v = parseFloat(el.value); if (!isFinite(v)) return;
    const cur = planSettings(L());
    api.store.apply({ type: 'setSettings', settings: { penPlan: { ...cur, [el.dataset.f]: v } } });
  };
  actions.potTake = (el) => { const a = accountById(L(), el.dataset.id); if (!a || !el.value) return; api.store.apply({ type: 'upsertAccount', account: { ...a, pension: { ...a.pension, accessDate: el.value } } }); };
  actions.planTfc = (el) => api.store.apply({ type: 'setSettings', settings: { penPlan: { ...planSettings(L()), tfc: el.dataset.v } } });

  R.tfcCard = (s) => {
    if (!s.pots.length && !s.finals.length) return '';
    const t = taxFreeCash(L(), todayISO());
    const dob = dobOf(), P = dob ? incomePlan(L(), todayISO(), dob) : null, u = P && !P.needDob ? P.tfcUse : null, pl = planSettings(L());
    const pa = estimateTax(taxYearOf(todayISO()), { other: 0, scot: !!L().settings?.scottish }).personalAllowance;
    const how = !u ? '' : pl.tfc === 'each'
      ? `<p><b>Your plan takes no lump sum.</b> Instead a quarter of each payment from your pots is tax-free: about <b>${whole(u.perYear)}</b> a year${u.fromAge != null ? ` from age ${u.fromAge} to ${u.toAge}` : ''}, ${whole(u.withPayments)} in all. So each year you can have your ${whole(pa)} personal allowance <b>plus</b> about ${whole(u.perYear)} from your pots before any income tax.${(() => { const dbL = P.finals.reduce((s2, x) => s2 + (x.lump || 0), 0), annL = Math.max(0, u.lumps - dbL); return `${dbL ? ` Your final salary lump sum (${whole(dbL)}) is still paid as cash, as schemes pay it that way.` : ''}${annL > 100 ? ` ${whole(annL)} is paid as cash when you buy an annuity: an annuity's income is all taxable, so its tax-free quarter comes as cash at the start.` : ''}`; })()}</p>${u.unused > 100000 ? `<p class="small">The tax-free part can only ever be a quarter of what each pot pays out, so with pots this size about ${whole(u.unused)} of the ${whole(LSA)} limit isn't needed. Nothing is lost: the limit is a ceiling, not an extra allowance.</p>` : ''}`
      : `<p><b>Your plan takes the tax-free cash as a lump sum at the start</b>: ${whole(u.lumps)} in all. After that, payments from your pots are fully taxable, apart from your ${whole(pa)} personal allowance.</p><p class="small">If you'd rather not take a lump sum, choose "No lump sum" and a quarter of every payment is tax-free instead, giving you tax-free income on top of your personal allowance.</p>`;
    const seg = `<div class="seg small center-seg tfc-seg"><button class="${pl.tfc !== 'each' ? 'on' : ''}" data-act="tfcMode" data-v="upfront">Lump sum at the start</button><button class="${pl.tfc === 'each' ? 'on' : ''}" data-act="tfcMode" data-v="each">No lump sum</button></div>`;
    return `<section class="card"><div class="report-head"><h2>Tax-free cash</h2><button class="link" data-act="tfcEdit">Already taken</button></div>
      <p class="small">You can usually take a quarter of each pot tax-free, up to a lifetime limit of ${whole(LSA)} across all your pensions (the lump sum allowance).</p>
      <div class="meter"><div class="meter-track"><span class="meter-fill ok" style="width:${Math.min(100, (t.used / LSA) * 100)}%"></span></div>
        <div class="meter-labels"><span>${whole(t.used)} used</span><span>${whole(t.left)} left</span></div></div>
      <ul class="kv">${t.pots.map((x) => `<li><span>${esc(x.a.name)}</span><b>${x.off ? '<small>not taking</small>' : whole(x.quarter)}</b></li>`).join('')}${t.finals.filter((x) => x.lump).map((x) => `<li><span>${esc(x.a.name)} lump sum</span><b>${whole(x.lump)}</b></li>`).join('')}</ul>
      ${t.capped ? `<p class="notice-inline">Together these are more than the ${whole(t.left)} you have left; the rest would be taxed as income.</p>` : `<p class="foot">Final salary lump sums use part of the same allowance.</p>`}
      ${how ? `<h3 class="sub">How your plan uses it</h3>${seg}${how}` : ''}</section>`;
  };
  // What the tax-free quarter is worth, three ways
  R.tfcValueCard = () => {
    const dob = dobOf(); if (!dob) return '';
    const v = tfcValue(L(), todayISO(), dob); if (!v || !v.each.P.pots.length) return '';
    const p = planSettings(L()), years = Math.max(1, v.each.P.rows.length);
    const rows = [['No lump sum (a quarter of each payment tax-free)', v.each, 'each'], ['Lump sum at the start', v.upfront, 'upfront'], ['No tax-free cash at all', v.none, null]];
    const best = Math.max(v.each.kept, v.upfront.kept);
    const diff = v.each.kept - v.upfront.kept;
    return `<section class="card"><div class="report-head"><h2>What tax-free cash saves you</h2></div>
      <p>Taking a quarter of your pots tax-free saves about <b>${whole(v.savedEach)}</b> in income tax over your retirement, to age ${p.untilAge}: around ${whole(Math.round(v.savedEach / years))} a year, in today's money.</p>
      <ul class="kv tfv">${rows.map(([name, x, mode]) => `<li class="${x.kept === best ? 'best' : ''}"><span>${name}${mode === p.tfc ? ' <i class="rk-b mine">Your plan</i>' : ''}<small>Tax ${whole(x.tax)} · kept after tax ${whole(x.kept)}</small></span>${mode && mode !== p.tfc ? `<button class="link" data-act="tfcMode" data-v="${mode}">Use</button>` : ''}</li>`).join('')}</ul>
      <p class="small">${Math.abs(v.savedEach - v.savedUpfront) < 50000 ? 'A lump sum and no lump sum save about the same tax, because a quarter is tax-free either way. ' : ''}${diff > 0 ? `With no lump sum the money stays invested and keeps growing, so you keep about ${whole(diff)} more over the plan. A lump sum gives you cash at the start, for example to clear a mortgage; these figures assume it's spent or kept as cash, and invested elsewhere it could grow too.` : diff < 0 ? `Here a lump sum leaves you ${whole(-diff)} better off.` : ''}</p>
      <p class="foot">Income tax only, at this year's rates for England, Wales and Northern Ireland. There's no National Insurance on pension income: State Pension, workplace and personal pensions and annuities are all free of it.</p></section>`;
  };
  actions.tfcMode = (el) => api.store.apply({ type: 'setSettings', settings: { penPlan: { ...(L().settings?.penPlan || {}), tfc: el.dataset.v } } });
  actions.tfcEdit = () => {
    const l = L(), pots = l.accounts.filter((a) => a.type === 'pension' && kindOf(a) === 'dc');
    const p = planSettings(l);
    const w = api.modal('Tax-free cash already taken', `<form class="form"><p class="small">Enter tax-free lump sums you've already had, so the app knows how much of the ${whole(LSA)} allowance is left.</p>
      ${pots.map((a) => `<label><span>${esc(a.name)} £</span><input name="p_${a.id}" inputmode="decimal" value="${a.pension?.tfcTaken ? (a.pension.tfcTaken / 100).toFixed(2) : ''}"></label>`).join('')}
      <label><span>From pensions not listed here £</span><input name="other" inputmode="decimal" value="${p.otherTfcTaken ? (p.otherTfcTaken / 100).toFixed(2) : ''}"></label>
      <div class="buttons"><button class="primary">Save</button></div></form>`);
    const form = $('form', w);
    form.addEventListener('submit', (e) => {
      e.preventDefault();
      const ops = pots.map((a) => ({ type: 'upsertAccount', account: { ...a, pension: { ...a.pension, tfcTaken: parseMoney(form['p_' + a.id].value) || 0 } } }));
      ops.push({ type: 'setSettings', settings: { penPlan: { ...p, otherTfcTaken: parseMoney(form.other.value) || 0 } } });
      api.store.apply(...ops); api.closeModal();
    });
  };

  R.allowanceCard = (s) => {
    if (!s.pots.length) return '';
    const l = L(), today = todayISO();
    const A = allowanceSummary(l, today);
    const y = taxYearOf(today);
    const paid = A.current.contributions;
    return `<section class="card"><div class="report-head"><h2>Paid in, ${taxYearLabel(y)}</h2><a class="link" href="#/reports/invest">Details</a></div>
      <div class="meter"><div class="meter-track"><span class="meter-fill ${paid > A.current.allowance ? 'bad' : 'ok'}" style="width:${Math.min(100, (paid / (A.current.allowance || 1)) * 100)}%"></span></div>
        <div class="meter-labels"><span>${whole(paid)} including tax relief</span><span>${whole(A.current.allowance)} allowance</span></div></div>
      ${A.mpaa ? `<p class="notice-inline">You took money flexibly from a pension on ${fmtDate(A.flexiDate)}, so the lower money purchase annual allowance of ${whole(A.current.allowance)} applies to pots, and unused allowance from earlier years can't be carried forward.</p>`
        : `<p class="foot">${A.carryForward ? `Unused allowance from the last three years: ${whole(A.carryForward)}, so up to ${whole(A.available)} could go in this year without a tax charge, if you earn at least that much. ` : ''}Payments from your employer count too: add them with “Record payment in” on each pot.</p>`}</section>`;
  };

  // The full inheritance tax picture lives on its own screen; here just the pensions point
  R.estateCard = () => {
    const e = estate(L(), todayISO());
    if (!e.pots) return '';
    return `<a class="card link-card" href="#/gifts"><span><b>Inheritance tax</b><small>From ${fmtDate(e.from)}, unused pension pots (${whole(e.pots)} today) count as part of your estate.${e.ihtAfter ? ` Tax could be about ${whole(e.ihtAfter)}.` : ''}</small></span><span class="chev">›</span></a>`;
  };

  // ---------------- State Pension
  actions.stateNew = (el) => {
    const owner = el?.dataset?.owner || undefined;
    const a = { id: uid('a'), name: owner ? `${(L().settings?.couple?.name || '').trim() || 'Partner'}'s State Pension` : 'State Pension', type: 'pension', opening: 0, taxFree: true, excludeNW: true, owner, pension: { kind: 'state', status: 'active' } };
    api.store.apply({ type: 'upsertAccount', account: a });
    location.hash = '#/pension/' + a.id;
    setTimeout(() => R.stateForm({ id: uid('v'), account: a.id, date: todayISO(), value: null }, true), 300);
  };
  R.stateForm = (v, isNew) => {
    const weekly = v.pension ? (v.pension / 52.18 / 100).toFixed(2) : '';
    const w = api.modal(isNew ? 'State Pension forecast' : 'Forecast', `<form class="form">
      <p class="small">Your forecast is at <b>gov.uk/check-state-pension</b>. It shows a weekly amount and how many years of National Insurance you have.</p>
      <label><span>Forecast date</span><input type="date" name="date" value="${esc(v.date)}" required></label>
      <label><span>Forecast a week £</span><input name="weekly" inputmode="decimal" value="${weekly}" placeholder="e.g. 241.30"></label>
      <p class="hint">The full new State Pension is ${whole(stateFull(taxYearOf(todayISO())))} a year this tax year.</p>
      <label><span>Years of National Insurance so far</span><input name="years" inputmode="numeric" value="${esc(v.niYears || '')}" placeholder="35 for the full amount"></label>
      <label><span>Note</span><input name="note" value="${esc(v.note || '')}"></label>
      <div class="buttons">${isNew ? '' : '<button type="button" class="danger" data-del>Delete</button>'}<button class="primary">Save</button></div></form>`);
    const form = $('form', w);
    $('[data-del]', form)?.addEventListener('click', () => { api.store.apply({ type: 'deleteValuation', id: v.id }); api.closeModal(); });
    form.addEventListener('submit', (e) => {
      e.preventDefault();
      const wk = parseMoney(form.weekly.value);
      if (!wk) { alert('Enter the weekly forecast'); return; }
      api.store.apply({ type: 'upsertValuation', valuation: { id: v.id, account: v.account, date: form.date.value, pension: Math.round(wk * 52.18), value: null, niYears: parseInt(form.years.value, 10) || null, note: form.note.value.trim() } });
      api.closeModal();
    });
  };
  R.stateBody = (a) => {
    const l = L(), st = statements(l, a.id), last = st[st.length - 1], dob = dobOf();
    const spa = a.pension?.accessDate || spaDate(dob);
    const full = stateFull(taxYearOf(todayISO()));
    return `<section class="card panel">
      <div class="stat-row"><div><span>Forecast</span><b>${last ? fmt(Math.round(last.pension / 52.18), 'GBP') : '—'}<small> a week</small></b><small class="small">${last ? `${whole(last.pension)} a year · ${fmtDate(last.date)}` : 'add your forecast'}</small></div>
        <div><span>Starts</span><b>${spa ? fmtDate(spa) : '—'}</b><small class="small">${spa && dob ? `age ${ageOn(dob, spa)}${!a.pension?.accessDate ? ', from your date of birth' : ''}` : 'add your date of birth'}</small></div></div>
      ${last?.niYears ? `<p class="small">${last.niYears} years of National Insurance. ${last.niYears < 35 ? `The full new State Pension usually needs 35; you may be able to fill gaps with voluntary contributions.` : 'Enough for the full new State Pension, if you have no contracted-out years.'}</p>` : ''}
      ${last && last.pension < full ? `<p class="foot">The full new State Pension is ${whole(full)} a year this tax year.</p>` : ''}
      <button class="primary wide" data-act="stateVal" data-id="${a.id}">${last ? 'Update forecast' : 'Add forecast'}</button>
      ${st.length > 1 ? `<details class="vals"><summary>Earlier forecasts (${st.length})</summary><ul class="kv">${[...st].reverse().map((v) => `<li data-act="stateEditVal" data-id="${v.id}"><span>${fmtDate(v.date)}</span><b>${whole(v.pension)} a year</b></li>`).join('')}</ul></details>` : ''}
      <p class="foot">The State Pension rises every April. State Pension age is rising from 66 to 67 for people born on or after 6 April 1960; the app works yours out from your date of birth unless you set it in Edit.</p></section>`;
  };
  actions.stateVal = (el) => R.stateForm({ id: uid('v'), account: el.dataset.id, date: todayISO(), value: null }, true);
  actions.stateEditVal = (el) => R.stateForm({ ...L().valuations.find((v) => v.id === el.dataset.id) }, false);

  // ---------------- pots: projection, payments in, withdrawals
  R.potExtras = (a) => {
    const l = L(), today = todayISO(), dob = dobOf(), cur = currencyOf(l, a.id);
    const plan = planSettings(l);
    const target = a.pension?.accessDate || (dob ? new Date(Date.UTC(+dob.slice(0, 4) + plan.retireAge, +dob.slice(5, 7) - 1, +dob.slice(8, 10))).toISOString().slice(0, 10) : null);
    const pr = target && target > today ? projectPot(l, a.id, today, target, plan) : null;
    const cc = chargeCost(l, a.id, today);
    const rows = contributionsByYear(l, a.id, 4, today);
    const dd = drawdown(l, a.id, today, dob, plan);
    const drawing = a.pension?.status === 'paying' || dd.lastYear > 0;
    const fold = api.fold;
    const IP = dob ? incomePlan(l, today, dob) : null;
    const me = IP?.pots?.find((q) => q.a.id === a.id);
    const howCard = me ? fold("How you'll take it", esc(me.label), `<p>${esc(me.label)}.${me.sim.boughtAt != null ? ` The annuity pays about ${whole(me.sim.annual, cur)} a year from ${me.sim.boughtAt} for life.` : ''}${me.sim.runsOut ? ` <b class="neg">The pot runs out at ${me.sim.runsOut}.</b>` : ''} In the first full year that's about <b>${whole(me.perYear, cur)}</b> in today's money.</p>
      <div class="btn-row"><button data-act="takeEdit" data-id="${a.id}">Change how</button><button class="link" data-act="takeCompare" data-id="${a.id}">Compare options</button></div>`, { open: true }) : '';
    const thisYearIn = rows.find((r) => r.year === taxYearOf(today))?.total || 0;
    return `${howCard}${pr ? fold('Looking ahead', `${whole(pr.real, cur)} at ${fmtDate(target)}, in today's money`, `
        <div class="stat-row"><div><span>At ${fmtDate(target)}</span><b>${whole(pr.real, cur)}</b><small class="small">in today's money · ${whole(pr.nominal, cur)} with inflation</small></div>
        <div><span>Paying in</span><b>${pr.monthly ? whole(pr.monthly, cur) : '£0'}<small> a month</small></b><small class="small">${a.pension?.contrib != null && a.pension.contrib !== '' ? 'as set in Edit' : 'average of the last year'}</small></div></div>
        <p class="foot">Assumes ${pr.growth}% growth a year${pr.charge ? `, less ${pr.charge}% charges` : ''}, and ${plan.inflation}% inflation. Change these under Annuities and other ways to take your pots, on Retirement › Each year.</p>`) : ''}
      ${cc != null ? fold('Charges', `About ${whole(cc, cur)} a year (${esc(a.pension.charge)}%)`, `<p>About ${whole(cc, cur)} a year at today's value (${esc(a.pension.charge)}%).${parseFloat(a.pension.charge) > 0.75 ? ' That is on the high side; many workplace and platform pensions charge under 0.5%.' : ''}</p>`) : ''}
      ${drawing ? fold('Taking money out', `${whole(dd.thisYear.gross, cur)} this tax year`, `
        <div class="stat-row"><div><span>This tax year</span><b>${whole(dd.thisYear.gross, cur)}</b><small class="small">before tax · ${whole(dd.thisYear.tax, cur)} tax · ${whole(dd.thisYear.free, cur)} tax-free</small></div>
        <div><span>Last 12 months</span><b>${whole(dd.lastYear, cur)}</b><small class="small">${dd.rate != null ? `${(dd.rate * 100).toFixed(1)}% of the pot` : ''}</small></div></div>
        ${dd.years ? `<p>At that rate the pot could last about <b>${dd.years} years</b>${dd.untilAge ? `, to age ${dd.untilAge}` : ''}, in today's money.</p>` : dd.lastYear ? '<p>At that rate the pot should last well beyond 60 years on these assumptions.</p>' : ''}
        <button class="wide" data-act="penOut" data-id="${a.id}">Record a withdrawal</button>`, { open: true }) : ''}
      ${fold('Paid in by tax year', rows.length ? `${whole(thisYearIn, cur)} so far this tax year` : 'Nothing recorded yet', `
        ${rows.length ? `<div class="tbl-wrap"><table class="tbl pen-tbl"><thead><tr><th>Year</th><th>You</th><th>Tax relief</th><th>Employer</th><th>Total</th></tr></thead><tbody>
          ${rows.map((r) => `<tr><td>${taxYearLabel(r.year).replace(/^20/, '')}</td><td>${whole(r.you + r.other, cur)}</td><td>${whole(r.relief, cur)}</td><td>${whole(r.employer, cur)}</td><td>${whole(r.total, cur)}</td></tr>`).join('')}</tbody></table></div>`
          : ''}
        <p class="foot">Payments from your bank account into this pension appear here by themselves${a.ras ? ', with the 25% tax relief the provider adds' : ''}. Use “Record payment in” for money that doesn't pass through your bank, such as your employer's payments or ones taken from your pay.</p>
        <div class="btn-row"><button data-act="penIn" data-id="${a.id}">＋ Record payment in</button>${!drawing ? `<button class="link" data-act="penOut" data-id="${a.id}">Record a withdrawal</button>` : ''}</div>`)}`;
  };

  actions.penIn = (el) => {
    const a = accountById(L(), el.dataset.id);
    const w = api.modal('Record payment in', `<form class="form">
      <label><span>Date</span><input type="date" name="date" value="${todayISO()}" required></label>
      <label><span>From</span><select name="pin"><option value="employer">My employer</option><option value="pay">Me, taken from my pay</option><option value="relief">Tax relief added by the provider</option><option value="other">Someone else, or a transfer in</option></select></label>
      <label><span>Amount £</span><input name="amount" inputmode="decimal" required></label>
      <label class="check"><input type="checkbox" name="repeat"> Every month (adds a scheduled payment)</label>
      <p class="hint">For payments from your own bank account, enter a transfer to ${esc(a.name)} in that account instead, so both balances change.</p>
      <div class="buttons"><button class="primary">Save</button></div></form>`);
    const form = $('form', w);
    form.addEventListener('submit', (e) => {
      e.preventDefault();
      const amt = Math.abs(parseMoney(form.amount.value) || 0); if (!amt) return;
      const payee = { employer: 'Employer contribution', pay: 'From my pay', relief: 'Tax relief', other: 'Payment in' }[form.pin.value];
      const t = { id: uid('t'), date: form.date.value, account: a.id, amount: amt, payee, category: null, memo: '', to: null, cleared: true, pin: form.pin.value };
      const ops = [{ type: 'upsertTxn', txn: t }];
      if (form.repeat.checked) {
        const d = +t.date.slice(8, 10);
        const [y, m] = t.date.split('-').map(Number);
        const next = new Date(Date.UTC(y, m, Math.min(d, 28))).toISOString().slice(0, 10);
        ops.push({ type: 'upsertSchedule', schedule: { id: uid('s'), template: { account: a.id, amount: amt, payee, category: null, memo: '', to: null, pin: form.pin.value }, freq: 'monthly', anchor: d, next, end: null, auto: true } });
      }
      api.store.apply(...ops); api.closeModal(); api.toast('Recorded');
    });
  };
  actions.penOut = (el) => {
    const l = L(), a = accountById(l, el.dataset.id);
    const w = api.modal('Record a withdrawal', `<form class="form">
      <label><span>Date</span><input type="date" name="date" value="${todayISO()}" required></label>
      <label><span>Paid into</span><select name="to">${api.accountOptions(l.accounts.find((x) => x.type === 'current' && !x.closed)?.id, a.id)}</select></label>
      <label><span>Amount before tax £</span><input name="gross" inputmode="decimal" required></label>
      <label><span>Of which tax-free £</span><input name="free" inputmode="decimal" placeholder="0"></label>
      <label><span>Tax taken off £</span><input name="tax" inputmode="decimal" placeholder="0"></label>
      <label class="check"><input type="checkbox" name="first" ${a.pension?.flexiDate ? '' : 'checked'}> This is taxable income from a pot (not only tax-free cash), so the lower money purchase allowance now applies to future payments in</label>
      <p class="hint">The amount paid into your account is the amount before tax less the tax. Tax-free cash taken counts against your lump sum allowance.</p>
      <div class="buttons"><button class="primary">Save</button></div></form>`);
    const form = $('form', w);
    if (a.pension?.flexiDate) form.first.closest('label').hidden = true;
    form.addEventListener('submit', (e) => {
      e.preventDefault();
      const gross = Math.abs(parseMoney(form.gross.value) || 0), free = Math.abs(parseMoney(form.free.value) || 0), tax = Math.abs(parseMoney(form.tax.value) || 0);
      if (!gross) return;
      const net = gross - tax;
      const t = { id: uid('t'), date: form.date.value, account: a.id, amount: -net, payee: 'Pension withdrawal', category: null, memo: tax ? `£${(gross / 100).toFixed(2)} before £${(tax / 100).toFixed(2)} tax` : '', to: form.to.value, cleared: true, pw: { gross, tax, free } };
      const pension = { ...a.pension, tfcTaken: (Number(a.pension?.tfcTaken) || 0) + free };
      if (!a.pension?.flexiDate && form.first.checked && gross > free) pension.flexiDate = t.date;
      if (pension.status !== 'paying') pension.status = 'paying';
      api.store.apply({ type: 'upsertTxn', txn: t }, { type: 'upsertAccount', account: { ...a, pension } });
      api.closeModal(); api.toast('Withdrawal recorded');
    });
  };

  // ---------------- final salary extras
  R.dbExtras = (a) => {
    const l = L(), dob = dobOf(), cur = currencyOf(l, a.id);
    const latest = dbGrowth(l, a.id).latest;
    if (!latest || !dob) return '';
    const ages = [55, 57, 60, 62, 65, 67, 68].filter((x) => ageOn(dob, todayISO()) < x);
    const opts = ages.map((age) => { const d = new Date(Date.UTC(+dob.slice(0, 4) + age, +dob.slice(5, 7) - 1, +dob.slice(8, 10))).toISOString().slice(0, 10); return { age, ...dbAt(a, latest, dob, d) }; });
    const spouse = parseFloat(a.pension?.spouse);
    const early = a.pension?.earlyFactor || '4', late = a.pension?.lateFactor || '5';
    return `<section class="card"><div class="report-head"><h2>Taking it earlier or later</h2></div>
      <div class="tbl-wrap"><table class="tbl pen-tbl"><thead><tr><th>Age</th><th>A year</th><th>Lump sum</th></tr></thead><tbody>
        ${opts.map((o) => `<tr class="${a.pension?.takeAge == o.age ? 'sel' : ''}"><td>${o.age}${o.factor && Math.abs(o.factor - 1) < 0.001 ? ' <small>normal</small>' : ''}</td><td>${whole(o.amount, cur)}</td><td>${o.lump ? whole(o.lump, cur) : '—'}</td></tr>`).join('')}</tbody></table></div>
      <p class="foot">Uses a ${early}% cut for each year early and a ${late}% increase for each year late, which you can change in Edit to match your scheme's figures. ${a.pension?.takeAge ? `Your retirement income assumes you take it at ${a.pension.takeAge}.` : 'Set an age in Edit to use it in your retirement income.'}</p>
      ${spouse ? `<p>If you die first, your spouse or partner would get about <b>${whole(latest.pension * spouse / 100, cur)}</b> a year (${spouse}%).</p>` : ''}
      <p class="foot">Statements usually quote final salary pensions in today's money; check yours says so.</p></section>`;
  };

  // ---------------- attachments on valuations and statements
  R.attachField = (form, v) => {
    const box = document.createElement('div');
    box.className = 'attach';
    box.innerHTML = `<span class="attach-lab">Statement or screenshot</span><ul class="attach-list"></ul><label class="btn attach-add">Attach a photo or PDF<input type="file" accept="image/*,application/pdf" hidden></label>`;
    const before = $('.buttons', form); form.insertBefore(box, before);
    let atts = [...(v.attachments || [])];
    const draw = () => {
      $('.attach-list', box).innerHTML = atts.map((x, i) => `<li><button type="button" class="link" data-view="${i}">${esc(x.name)}</button><button type="button" class="sp-del" data-rm="${i}" aria-label="Remove ${esc(x.name)}">×</button></li>`).join('');
      $$('[data-view]', box).forEach((b) => b.addEventListener('click', () => api.viewAttachment(atts[+b.dataset.view])));
      $$('[data-rm]', box).forEach((b) => b.addEventListener('click', async () => { const x = atts[+b.dataset.rm]; if (!confirm(`Remove ${x.name}? It's deleted from OneDrive.`)) return; atts.splice(+b.dataset.rm, 1); draw(); try { await api.store.storage.remove(x.path); } catch { /* gone */ } }));
    };
    draw();
    $('input[type=file]', box).addEventListener('change', async (e) => {
      const f = e.target.files[0]; if (!f) return;
      if (f.size > 25 * 1024 * 1024) { alert('That file is over 25 MB.'); return; }
      const path = `Attachments/pensions/${v.account}/${Date.now()}-${f.name.replace(/[\\/:*?"<>|#%]/g, '_')}`;
      const lab = $('.attach-lab', box); lab.textContent = 'Uploading…';
      try { await api.store.storage.upload(path, f); atts.push({ name: f.name, path, type: f.type, size: f.size }); draw(); } catch (err) { alert("Couldn't upload it: " + err.message); }
      lab.textContent = 'Statement or screenshot'; e.target.value = '';
    });
    return () => atts;
  };

  return R;
}
