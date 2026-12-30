// Retirement › Plan › Your income plan › Will it last? Four screens:
//   #/odds         the chance it lasts, or the safe amount; the spread of outcomes
//   #/odds/years   every start year since 1900
//   #/odds/levers  what improves your odds
//   #/odds/guard   guardrails
//   #/odds/state   if the State Pension changes
// The sums run in a background worker on the device (odds-worker.js); nothing is sent anywhere.
import { todayISO } from './ledger.js';
import { targetSettings, targetPlan, STATE_TESTS, stateTestOf, DRAWS } from './target.js';
import { lifePeople, chanceReach, chanceEither, HEALTH, LIFE_SOURCE } from './life.js';
import { coupleOn, coupleSettings, partnerName } from './couple.js';
import { oddsSettings, CONFS, runJob } from './odds.js';
import { HIST_FROM, HIST_TO } from './history-uk.js';
import { annuityRate, ANNUITY_RATES_DATE } from './retire.js';
import { fmtDate } from './ledger.js';

export function installOdds(api) {
  const { esc, actions, views } = api;
  const L = () => api.L;
  const gbp = (p) => '£' + Math.round((p || 0) / 100).toLocaleString('en-GB');
  const short = (p) => { const v = Math.round((p || 0) / 100); return Math.abs(v) >= 1e6 ? `£${(v / 1e6).toFixed(1)}m` : Math.abs(v) >= 1e4 ? `£${Math.round(v / 1000)}k` : `£${v.toLocaleString('en-GB')}`; };
  const dobOf = () => { const d = L().settings?.dob; return d && !/^\d{4}$/.test(String(d)) ? d : null; };
  const os = () => oddsSettings(L());
  const saveOdds = (patch) => api.store.apply({ type: 'setSettings', settings: { odds: { ...os(), ...patch, guard: { ...os().guard, ...(patch.guard || {}) } } }, noUndo: true, noAudit: true });
  const tcfg = () => targetSettings(L());
  const saveTarget = (patch) => api.store.apply({ type: 'setSettings', settings: { penTarget: { ...tcfg(), ...patch } } });
  const saveSrcs = (fn) => { const c = tcfg(), so = { ...(c.sources || {}) }; const T = targetPlan(L(), todayISO(), dobOf(), {}); for (const s of T.srcs || []) { const v = fn(s); if (v) so[s.id] = { ...(so[s.id] || {}), ...v }; } saveTarget({ sources: so }); };

  // ---------- background sums: remembered until anything changes
  let rev = 0, worker = null, seq = 0;
  const cache = new Map(), waiting = new Map();
  api.store.on(() => { rev++; cache.clear(); });
  const done = (key, val) => { cache.set(key, val); if (/^#\/(odds|target\/review|couple|oneoffs|charges|sale)/.test(location.hash)) api.render(); };
  const startWorker = () => {
    if (worker !== null) return worker;
    try { worker = typeof Worker === 'function' ? new Worker('./odds-worker.js') : false; } catch { worker = false; }
    if (worker) {
      worker.onmessage = (e) => { const w = waiting.get(e.data.id); if (!w) return; waiting.delete(e.data.id); done(w.key, e.data.error ? { error: e.data.error } : e.data.result); };
      worker.onerror = () => { worker.terminate?.(); worker = false; for (const w of waiting.values()) local(w.key, w.msg); waiting.clear(); };
    }
    return worker;
  };
  const local = (key, m) => setTimeout(() => { try { done(key, runJob(m.job, m.L, m.today, m.dob, m.args)); } catch (err) { done(key, { error: String(err.message || err) }); } }, 30);
  const get = (job, args = {}) => {
    const dob = dobOf(); if (!dob) return { needDob: true };
    const key = rev + '|' + job + '|' + JSON.stringify(args);
    if (cache.has(key)) return cache.get(key);
    cache.set(key, null);
    const m = { id: ++seq, job, L: L(), today: todayISO(), dob, args };
    const w = startWorker();
    if (w) { waiting.set(m.id, { key, msg: m }); try { w.postMessage(m); } catch { waiting.delete(m.id); local(key, m); } }
    else local(key, m);
    return null;
  };
  const busy = (what = 'Working it out') => `<section class="card od-busy" aria-live="polite"><span class="od-spin" aria-hidden="true"></span><span>${what}: running your plan through ${os().runs.toLocaleString('en-GB')} futures…</span></section>`;
  const failed = (r) => `<section class="card"><p class="bill-warn">Couldn't work this out: ${esc(r.error)}</p></section>`;

  const head = (title, back = '#/odds', backLabel = 'Will it last?') => `<header><a href="${back}" class="back">‹ ${backLabel}</a><a class="link" href="#/help/pensions">Help</a></header><h1 class="pad">${title}</h1>`;
  const guardArgs = () => { const g = os().guard; return g.on ? { guard: g } : { guard: { on: false } }; };
  const base = () => ({ age: os().age, ...guardArgs() });

  // ---------- 1. Will it last?
  const ring = (pct) => { const c = 238.8; return `<svg class="od-ring" width="92" height="92" viewBox="0 0 92 92" role="img" aria-label="${pct}%"><circle cx="46" cy="46" r="38" fill="none" stroke="var(--line-2)" stroke-width="10"/><circle cx="46" cy="46" r="38" fill="none" stroke="${pct >= 85 ? 'var(--series-in)' : pct >= 70 ? '#e3a72f' : 'var(--bad)'}" stroke-width="10" stroke-linecap="round" stroke-dasharray="${(c * pct / 100).toFixed(1)} ${c}" transform="rotate(-90 46 46)"/><text x="46" y="53" text-anchor="middle" font-size="23" font-weight="700" fill="currentColor" font-family="var(--serif)">${pct}%</text></svg>`; };
  const fanChart = (O, endAge = O.age) => {
    const W = 330, H = 190, l = 44, r = 6, t = 10, b = 26, f = O.fan;
    const max = Math.max(...f.map((x) => x.p90), 1);
    const step = max > 4e8 ? 2e8 : max > 2e8 ? 1e8 : max > 8e7 ? 5e7 : 2e7;
    const top = Math.ceil(max / step) * step;
    const X = (i) => l + (W - l - r) * (f.length > 1 ? i / (f.length - 1) : 0), Y = (v) => t + (H - t - b) * (1 - v / top);
    const line = (k) => f.map((x, i) => `${i ? 'L' : 'M'}${X(i).toFixed(1)} ${Y(x[k]).toFixed(1)}`).join(' ');
    const band = `${line('p90')} ${[...f].reverse().map((x, j) => `L${X(f.length - 1 - j).toFixed(1)} ${Y(x.p10).toFixed(1)}`).join(' ')} Z`;
    let grid = ''; for (let v = 0; v <= top; v += step) grid += `<line x1="${l}" x2="${W - r}" y1="${Y(v)}" y2="${Y(v)}" stroke="var(--line-2)"/><text x="${l - 5}" y="${Y(v) + 3}" text-anchor="end" font-size="10" fill="var(--muted)">${short(v)}</text>`;
    const ticks = f.map((x, i) => ({ x, i })).filter(({ x, i }) => i === 0 || i === f.length - 1 || (x.age % 10 === 0 && i < f.length - 3));
    return `<svg class="od-fan" viewBox="0 0 ${W} ${H}" role="img" aria-label="Your money in today's money: middle outcome ${short(f[f.length - 1].p50)} at ${f[f.length - 1].age}; 8 in 10 futures between ${short(f[f.length - 1].p10)} and ${short(f[f.length - 1].p90)}">${grid}
      <path d="${band}" fill="var(--series-in)" fill-opacity=".16"/><path d="${line('p10')}" fill="none" stroke="#c46a2b" stroke-width="2" stroke-dasharray="5 4"/><path d="${line('p50')}" fill="none" stroke="var(--series-line)" stroke-width="2.5"/>
      ${ticks.map(({ x, i }) => `<text x="${X(i)}" y="${H - 8}" text-anchor="${i === 0 ? 'start' : i === f.length - 1 ? 'end' : 'middle'}" font-size="10" fill="var(--muted)">${i === f.length - 1 ? endAge : x.age}</text>`).join('')}</svg>`;
  };
  const mixCard = () => {
    const T = targetPlan(L(), todayISO(), dobOf(), {});
    const inv = (T.srcs || []).filter((s) => !s.cashLike);
    const cash = (T.srcs || []).filter((s) => s.cashLike);
    const pick = (T.srcs || []).filter((s) => s.kind === 'pot' || ['isa', 'investment'].includes(s.a.type));
    const opts = [0, 20, 40, 60, 80, 100];
    return `<details class="card od-mix" data-fold="odMix"><summary><b>How your money is invested</b><small>${inv.map((s) => `${esc(s.a.name)} ${s.shares}% shares`).join(', ')}${cash.length ? `; ${cash.map((s) => esc(s.a.name)).join(', ')} in cash` : ''}. Tap to change.</small></summary>
      <p class="small">Shares, with the rest in gilts (UK government bonds). The odds use what each actually returned in the past; your charges come off as in your plan.</p>
      ${pick.map((s) => `<label class="ip-field"><span>${esc(s.a.name)}</span><select data-on="change" data-act="odMix" data-id="${s.id}" aria-label="${esc(s.a.name)}: how it's invested">${s.kind === 'pot' ? '' : `<option value="cash" ${s.cashLike ? 'selected' : ''}>Cash</option>`}${opts.map((o) => `<option value="${o}" ${!s.cashLike && s.shares === o ? 'selected' : ''}>${o}% shares</option>`).join('')}</select></label>`).join('')}
      ${cash.length ? `<p class="small">Cash savings and cash ISAs earn what cash paid each year.</p>` : ''}</details>`;
  };
  const howCard = () => `<p class="foot pad">How this works: your plan, with its tax, charges and income, is run on ${os().runs.toLocaleString('en-GB')} futures made from real UK returns and inflation, ${HIST_FROM} to ${HIST_TO}, joined in runs of 5 years so bad years keep the inflation that came with them. Your final salary pensions rise with prices up to 5% a year, the State Pension by at least 2.5%, and tax thresholds follow prices after April 2031. In a bad year the plan uses anything you haven't kept in reserve, paying 40% if it must. "Lasts" means your income target is met every year to ${os().age}. Past returns don't promise future ones: this is a guide, not advice. Data: Jordà-Schularick-Taylor Macrohistory Database (CC BY-NC-SA 4.0) to 2020; then FTSE All-Share, FTSE Actuaries gilts, Bank Rate and ONS CPI.</p>`;

  views.odds = (arg) => {
    if (arg === 'years') return yearsView();
    if (arg === 'levers') return leversView();
    if (arg === 'guard') return guardView();
    if (arg === 'annuity') return annuityView();
    if (arg === 'state') return stateView();
    if (arg === 'ways') return waysView();
    if (arg === 'defer') return api.deferView();
    const o = os(), c = tcfg();
    if (!dobOf()) return `${api.retireTabs('odds')}<section class="card"><p class="small">Add your date of birth on Retirement › Pensions first.</p></section>`;
    const amt = o.show === 'amt', life = o.mode === 'life';
    const O = get('odds', base());
    const LO = life && !amt ? get('life', { ...guardArgs(), runs: Math.min(600, o.runs) }) : null;
    const couple = coupleOn(L()) && !!coupleSettings(L()).dob, them = partnerName(L()) || 'your partner';
    const S = amt ? get('safe', { ...base(), confs: CONFS }) : null;
    let res = '';
    if (!amt && life) {
      if (!LO) res = busy('Working it out for your lifetime');
      else if (LO.error) res = failed(LO);
      else if (LO.needDob) res = `<p class="small">${LO.partner ? `Add ${esc(them)}'s date of birth under Household first.` : 'Add your date of birth first.'}</p>`;
      else res = `<div class="od-res">${ring(LO.pct)}<p><b>Lasts as long as ${couple ? 'either of you lives' : 'you live'} in ${LO.pct} of 100 futures.</b> Each future picks a lifetime${couple ? ' for each of you' : ''} from the life tables, as well as what markets do.</p></div>
        <p class="od-note ${LO.pct >= 85 ? 'ok' : 'warn'}">${LO.pct >= 85 ? 'Good: planners usually aim for 85% or more.' : LO.pct >= 70 ? 'Below the usual 85%. See what improves your odds, below.' : 'A real risk of running short in your lifetime. See what improves your odds, below.'}</p>`;
    } else if (!amt) {
      if (!O) res = busy();
      else if (O.error) res = failed(O);
      else if (O.needDob) res = '';
      else res = `<div class="od-res">${ring(O.pct)}<p><b>Lasts to ${o.age} in ${O.pct} of 100 futures.</b>${O.pct < 100 ? ` In the other ${100 - O.pct}, money runs short${O.shortAt ? `, at ${O.shortAt} on average` : ''}.` : ''}</p></div>
        <p class="od-note ${O.pct >= 85 ? 'ok' : 'warn'}">${O.pct >= 95 ? 'Very safe. You may be able to spend more: switch to Safe monthly amount to see how much.' : O.pct >= 85 ? 'Good: planners usually aim for 85% or more, and adjust if markets go badly.' : O.pct >= 70 ? 'Below the usual 85%. See what improves your odds, below.' : 'A real risk of running short. See what improves your odds, below.'}</p>`;
    } else {
      const s = S && !S.error ? S[o.conf] : null;
      res = `<p class="small od-q">How sure do you want to be?</p>
        <div class="seg small od-seg" role="radiogroup" aria-label="How sure">${CONFS.map((v, i) => `<button role="radio" aria-checked="${o.conf === v}" class="${o.conf === v ? 'on' : ''}" data-act="odConf" data-v="${v}">${v}%<small>${['Some risk', 'Usual', 'Very safe'][i]}</small></button>`).join('')}</div>
        ${!S ? busy('Finding your safe amount') : S.error ? failed(S) : `<div class="od-safe"><small>${o.conf}% sure it lasts to ${o.age}, you can take</small><b>${gbp(s.monthly)} <span>a month</span></b><small>${s.monthly >= c.monthly ? `${gbp(s.monthly - c.monthly)} more than` : `${gbp(c.monthly - s.monthly)} less than`} your ${gbp(c.monthly)} target</small>
          ${Math.abs(s.monthly - c.monthly) >= 1000 ? `<button class="od-use" data-act="odUse" data-v="${s.monthly}">Use this as my target</button>` : ''}</div>`}`;
    }
    const fan = O && !O.error && !O.needDob ? `<h2 class="pad ip-h">What your money could do</h2><p class="pad small">Pensions, ISAs and savings together, in today's money.</p>
      <section class="card">${fanChart(O)}
        <ul class="od-key"><li><i class="mid"></i><span>Middle outcome</span><b>${short(O.fan[O.fan.length - 1].p50)} at ${o.age}</b></li>
        <li><i class="band"></i><span>8 in 10 futures end in here</span><b>${short(O.fan[O.fan.length - 1].p10)} to ${short(O.fan[O.fan.length - 1].p90)}</b></li>
        <li><i class="bad"></i><span>A bad case, 1 in 10</span><b>${O.fan[O.fan.length - 1].p10 < 1000000 ? `runs out${O.bad.shortAge ? ` at ${O.bad.shortAge}` : ''}` : `${short(O.fan[O.fan.length - 1].p10)} left`}</b></li></ul></section>` : '';
    return `${api.retireTabs('odds')}
      <section class="card od-top">
        <p class="small">${gbp(c.monthly)} a month after tax${c.shape.kind === 'step' ? `, ${gbp(c.shape.later)} from ${c.shape.age}` : ''}, ${c.growth.mode === 'inflation' ? 'rising with inflation' : 'rising as in your plan'}${o.guard.on ? ', with guardrails' : ''}</p>
        <div class="seg small od-seg" role="radiogroup" aria-label="How long to plan for"><button role="radio" aria-checked="${life}" class="${life ? 'on' : ''}" data-act="odMode" data-v="life">As long as you live</button><button role="radio" aria-checked="${!life}" class="${life ? '' : 'on'}" data-act="odMode" data-v="age">To a fixed age</button></div>
        ${life && !amt ? '' : `<div class="ip-stepper"><span>Plan to age</span><button data-act="odAge" data-v="-1" aria-label="Younger">−</button><b>${o.age}</b><button data-act="odAge" data-v="1" aria-label="Older">+</button></div>`}
        ${life && amt ? '<p class="small">The safe amount uses a fixed age.</p>' : ''}
        <div class="seg small od-seg" role="radiogroup" aria-label="Show the answer as"><button role="radio" aria-checked="${!amt}" class="${amt ? '' : 'on'}" data-act="odShow" data-v="pct">Chance it lasts</button><button role="radio" aria-checked="${amt}" class="${amt ? 'on' : ''}" data-act="odShow" data-v="amt">Safe monthly amount</button></div>
        ${res}
      </section>
      ${fan}
      ${lifeCard(life && !amt ? LO : null)}
      ${couple ? jointCard(life && !amt ? LO : get('life', { ...guardArgs(), runs: Math.min(600, o.runs) })) : ''}
      <nav class="ip-nav">
        <a class="card link-card" href="#/odds/ways"><span><b>How you take your money</b><small>${(() => { const d = tcfg().draw; return d && DRAWS[d.kind] && d.kind !== 'target' ? `In your plan: ${d.kind === 'pct' ? `${d.pct ?? 4}% of your pots each year` : 'spread over your remaining years'}` : 'Your target, guardrails, a % of your pots, or spread over your years'; })()}</small></span><span class="chev">›</span></a>
        <a class="card link-card" href="#/odds/state"><span><b>If the State Pension changes</b><small>${(() => { const t = stateTestOf(tcfg().stateTest); const on = Object.keys(STATE_TESTS).filter((k) => t[k]); return on.length ? `In your plan: ${on.map((k) => STATE_TESTS[k].toLowerCase()).join(', ')}` : 'Later, smaller, or none at all'; })()}</small></span><span class="chev">›</span></a>
        <a class="card link-card" href="#/odds/years"><span><b>Every start year since ${HIST_FROM}</b><small>What would have happened if you'd retired then</small></span><span class="chev">›</span></a>
        <a class="card link-card" href="#/odds/levers"><span><b>What improves your odds</b><small>Each change, ranked by how much it helps</small></span><span class="chev">›</span></a>
        <a class="card link-card" href="#/odds/annuity"><span><b>Annuity or drawdown?</b><small>A guaranteed income for life from a pot, against keeping it invested</small></span><span class="chev">›</span></a>
        <a class="card link-card" href="#/odds/guard"><span><b>Guardrails</b><small>${o.guard.on ? `On: ${o.guard.cut}% less after a bad year` : 'Spend a little less after bad years'}</small></span><span class="chev">›</span></a>
      </nav>
      ${mixCard()}
      ${howCard()}`;
  };

  // ---------- how long you might live
  const pc = (x) => `${Math.round(x * 100)}%`;
  const lifeSet = () => L().settings?.life || {};
  const lifeCard = (LO) => {
    const { me, them: th } = lifePeople(L());
    if (!me) return '';
    const today = todayISO(), ages = [85, 90, 95];
    const meAge = Math.floor((Date.parse(today) - Date.parse(me.dob)) / (365.25 * 86400000));
    const thAge = th ? Math.floor((Date.parse(today) - Date.parse(th.dob)) / (365.25 * 86400000)) : 0, nm = esc(partnerName(L()) || 'Partner');
    const row = (name, fn) => `<tr><th scope="row">${name}</th>${ages.map((a) => `<td>${pc(fn(a))}</td>`).join('')}</tr>`;
    const sel = (k, v, opts, label) => `<label class="ip-field"><span>${label}</span><select data-on="change" data-act="lfSet" data-k="${k}" aria-label="${label}">${Object.entries(opts).map(([x, n]) => `<option value="${x}" ${v === x ? 'selected' : ''}>${n}</option>`).join('')}</select></label>`;
    const ls = lifeSet(), sexes = { m: 'Male', f: 'Female' }, health = Object.fromEntries(Object.entries(HEALTH).map(([k, h]) => [k, h.name]));
    // money against lifetimes: the chance money still lasts, beside the chance one of you is alive
    let chart = '';
    if (LO?.curve?.length > 1) {
      const W = 330, H = 150, l = 34, r = 6, t = 8, b = 22, xs = LO.curve, a0 = xs[0].age, a1 = xs[xs.length - 1].age;
      const X = (a) => l + (W - l - r) * ((a - a0) / Math.max(1, a1 - a0)), Y = (v) => t + (H - t - b) * (1 - v / 100);
      const alive = xs.map((x) => ({ age: x.age, pct: Math.round(100 * (th ? chanceEither(me, th, today, x.age) : chanceReach(me, today, x.age))) }));
      const path = (pts) => pts.map((x, i) => `${i ? 'L' : 'M'}${X(x.age).toFixed(1)} ${Y(x.pct).toFixed(1)}`).join(' ');
      const ahead = xs.every((x, i) => x.pct >= alive[i].pct - 2);
      const cross = xs.find((x, i) => x.pct < alive[i].pct - 2);
      chart = `<h3 class="sh-h">Your money, against ${th ? 'your lifetimes' : 'your lifetime'}</h3>
        <svg class="od-fan" viewBox="0 0 ${W} ${H}" role="img" aria-label="Chance money lasts against chance ${th ? 'either of you is' : 'you are'} alive, by age">
        ${[0, 50, 100].map((v) => `<line x1="${l}" x2="${W - r}" y1="${Y(v)}" y2="${Y(v)}" stroke="var(--line-2)"/><text x="${l - 4}" y="${Y(v) + 3}" text-anchor="end" font-size="10" fill="var(--muted)">${v}%</text>`).join('')}
        <path d="${path(xs)}" fill="none" stroke="var(--series-line)" stroke-width="2.5"/><path d="${path(alive)}" fill="none" stroke="#c46a2b" stroke-width="2" stroke-dasharray="5 4"/>
        ${[a0, Math.round((a0 + a1) / 2), a1].map((a, i) => `<text x="${X(a)}" y="${H - 6}" text-anchor="${['start', 'middle', 'end'][i]}" font-size="10" fill="var(--muted)">${a}</text>`).join('')}</svg>
        <ul class="od-key"><li><i class="mid"></i><span>Money still lasts</span></li><li><i class="bad"></i><span>${th ? 'Either of you alive' : 'You alive'}</span></li></ul>
        <p class="small">${ahead ? `Your money stays ahead of ${th ? 'your lifetimes' : 'your lifetime'}: at every age, the chance it still lasts is higher than the chance ${th ? 'one of you is' : 'you are'} still alive.` : `From about ${cross.age}, the chance your money lasts falls below the chance ${th ? 'one of you is' : 'you are'} still alive. That gap is the risk to plan for.`}</p>`;
    }
    return `<h2 class="pad ip-h">How long you might live</h2><section class="card od-life">
      <table class="od-lt"><thead><tr><th scope="col">Chance of reaching</th>${ages.map((a) => `<th scope="col">${a}</th>`).join('')}</tr></thead><tbody>
      ${row(`You, ${meAge} today`, (a) => chanceReach(me, today, a))}
      ${th ? row(`${nm}, ${thAge} today`, (a) => chanceReach(th, today, a + (thAge - meAge))) + row('Either of you', (a) => chanceEither(me, th, today, a)) : ''}</tbody></table>
      ${th ? `<p class="small">${nm}'s column is at the same date as yours: when you reach 85, ${nm} is ${85 + thAge - meAge}.</p>` : ''}
      <div class="two">${sel('sex', ls.sex || 'm', sexes, 'You')}${sel('health', ls.health || 'avg', health, 'Your health')}</div>
      ${th ? `<div class="two">${sel('partnerSex', ls.partnerSex || (ls.sex === 'f' ? 'm' : 'f'), sexes, nm)}${sel('partnerHealth', ls.partnerHealth || 'avg', health, `${nm}'s health`)}</div>` : ''}
      ${chart}
      <p class="foot">From the ${LIFE_SOURCE}. Health shifts the chances a little each way. A guide, not a forecast.</p></section>`;
  };
  // ---------- both of you, on the same futures
  const jointCard = (LO) => {
    const c = coupleSettings(L()), nm = esc(partnerName(L()) || 'your partner'), after = c.after ?? 67;
    const body = !LO ? busy('Working it out for both of you') : LO.error ? failed(LO) : LO.needDob ? '' : !LO.couple ? '' : `<ul class="od-joint">
      <li><span>Lasts while both of you are alive</span><b>${LO.both}%</b></li>
      <li><span>Lasts for ${nm} if you die first</span><b>${LO.meFirst ?? '—'}%</b></li>
      <li><span>Lasts for you if ${nm} dies first</span><b>${LO.themFirst ?? '—'}%</b></li></ul>`;
    return `<h2 class="pad ip-h">Both of you, on the same futures</h2><section class="card">${body}
      <p class="small">Each future picks when each of you dies, as well as what markets do. When one of you dies, the household's spending falls to the share below, their State Pension stops, their pots pass to the other, and the survivor gets the widow's share of their final salary pension (set on each pension).</p>
      <label class="ip-field"><span>Spending after one of you dies</span><select data-on="change" data-act="cpAfter" aria-label="Spending after one of you dies">${[[50, 'Half'], [60, '60%'], [67, 'Two-thirds'], [75, 'Three-quarters'], [100, 'The same']].map(([v, n]) => `<option value="${v}" ${after === v ? 'selected' : ''}>${n} of what you spend together</option>`).join('')}</select></label></section>`;
  };
  actions.odMode = (el) => saveOdds({ mode: el.dataset.v });
  actions.lfSet = (el) => api.store.apply({ type: 'setSettings', settings: { life: { ...lifeSet(), [el.dataset.k]: el.value } }, noUndo: true });
  actions.cpAfter = (el) => api.store.apply({ type: 'setSettings', settings: { couple: { ...(L().settings?.couple || {}), after: +el.value } } });

  // ---------- how you take your money
  const waysView = () => {
    const c = tcfg(), o = os(), g = o.guard;
    const R = get('ways', { age: o.age, guard: { ...g, on: true }, pct: 4, real: 2, runs: Math.min(500, o.runs) });
    const d = c.draw && c.draw.kind !== 'target' ? c.draw.kind : g.on ? 'guard' : 'target';
    const pick = sessionStorage.getItem('odWay') || d;
    const NAMES = { target: ['Your target, rising with prices', `${gbp(c.monthly)} a month after tax, whatever markets do, until the money runs out.`],
      guard: ['With guardrails', `${g.cut}% less in a year after your investments fall, never below ${gbp(g.floor ?? Math.round(c.monthly * 0.9))}.`],
      pct: ['A % of your pots each year', 'Take 4% of your pots and investments each April, plus your guaranteed pensions.'],
      years: ['Spread over your remaining years', `Each April, take what's invested spread over the years left to ${o.age}, assuming 2% a year above prices.`] };
    const H = `${head('How you take your money')}<p class="pad small ip-intro al-first">Four ways, tried on the same futures. "Met" means your ${gbp(c.monthly)} a month is reached every year.</p>`;
    const cards = `<div class="od-ways">${Object.keys(NAMES).map((k) => `<button class="card od-way ${k === pick ? 'sel' : ''}" data-act="odWay" data-v="${k}" aria-pressed="${k === pick}"><span><b>${NAMES[k][0]}</b>${k === d ? '<i class="chip">In your plan</i>' : ''}</span><small>${esc(NAMES[k][1])}</small></button>`).join('')}</div>`;
    if (!R) return `${H}${cards}${busy('Trying each way')}`;
    if (R.error) return `${H}${cards}${failed(R)}`;
    const w = R.ways.find((x) => x.key === pick) || R.ways[0];
    if (w.needDob) return `${H}${cards}`;
    const xs = w.bad || [], max = Math.max(...xs.map((x) => Math.max(x.month, x.want)), 1);
    const bars = xs.length ? `<p class="small">Your income each year in a bad future (1 in 10), in today's money; the line is your target.</p>
      <div class="od-bars od-wbars" role="img" aria-label="Monthly income each year in a bad future">${xs.map((x) => `<i class="${x.month < x.want * 0.97 ? 'cut' : ''}" style="height:${Math.max(2, x.month / max * 100).toFixed(0)}%" title="${x.age}: ${gbp(x.month)}"></i>`).join('')}<b class="od-want" style="bottom:${(c.monthly / max * 100).toFixed(0)}%"></b></div>
      <div class="od-axis"><span>${xs[0].age}</span><span>${xs[Math.floor(xs.length / 2)].age}</span><span>${xs[xs.length - 1].age}</span></div>` : '';
    const note = { target: 'Steady until it isn\'t: in a bad future the pots can run dry, and income falls to your guaranteed pensions.', guard: 'A few leaner years after falls keep the pots going for longer.', pct: 'It can\'t run out, but income follows markets, and it tends to leave the most behind: you may underspend.', years: 'Uses everything by the end, so you spend more along the way, but income rises and falls with markets.' }[pick];
    return `${H}${cards}
      <section class="card"><b>${NAMES[pick][0]}</b>
        <div class="od-stats"><div><small>Your target met every year</small><b>${w.pct}%</b></div><div><small>Typical month</small><b>${gbp(w.typ)}</b></div>
        <div><small>Lowest month, 1 in 10</small><b>${gbp(w.low)}</b></div><div><small>Left at ${o.age}, typical</small><b>${short(w.left)}</b></div></div>
        ${bars}<p class="small">${note}</p>
        ${pick === d ? '<p class="bill-ok">✓ This is how your plan takes your money.</p>' : `<button class="primary wide" data-act="odWayUse" data-v="${pick}">Use this in my plan</button>`}</section>
      <p class="foot pad">A % of your pots and Spread over your years can't run out, so what matters is how low your income gets. Your final salary and State Pensions come on top in every way. Tax is worked out as in your plan. Tried on ${R.runs.toLocaleString('en-GB')} futures. A guide, not advice.</p>`;
  };
  actions.odWay = (el) => { sessionStorage.setItem('odWay', el.dataset.v); api.render(); };
  actions.odWayUse = (el) => {
    const v = el.dataset.v;
    if (v === 'guard') { saveOdds({ guard: { on: true } }); saveTarget({ draw: null }); }
    else if (v === 'target') { saveOdds({ guard: { on: false } }); saveTarget({ draw: null }); }
    else { saveOdds({ guard: { on: false } }); saveTarget({ draw: v === 'pct' ? { kind: 'pct', pct: 4 } : { kind: 'years', real: 2 } }); }
    sessionStorage.removeItem('odWay');
    api.toast('Your plan now uses this');
  };

  // ---------- if the State Pension changes
  const stTry = () => { try { return JSON.parse(sessionStorage.getItem('odState') || 'null'); } catch { return null; } };
  const stateView = () => {
    const kept = stateTestOf(tcfg().stateTest);
    const pick = stTry() || Object.fromEntries(Object.keys(STATE_TESTS).map((k) => [k, !!kept[k]]));
    const subs = { later: 'A year after your State Pension age', cut: 'As if the full rate were cut by a fifth', prices: 'No triple lock: no 2.5% floor, no rise with earnings', none: 'The harshest test' };
    const sw = (k) => `<div class="od-row"><span><b>${STATE_TESTS[k]}</b><small>${subs[k]}</small></span><button role="switch" aria-checked="${!!pick[k]}" class="od-switch ${pick[k] ? 'on' : ''}" data-act="stTog" data-k="${k}" aria-label="${STATE_TESTS[k]}"><i></i></button></div>`;
    // the plan's own State Pension test is left off here, so "today's rules" really is today's rules
    const R = get('stateTests', { ...base(), pick, runs: Math.min(400, os().runs), conf: os().conf });
    const any = Object.values(pick).some(Boolean);
    const same = Object.keys(STATE_TESTS).every((k) => !!pick[k] === !!kept[k]);
    let res;
    if (!R) res = busy('Testing your plan');
    else if (R.error) res = failed(R);
    else if (R.needDob) res = '<section class="card"><p class="small">Add your date of birth first.</p></section>';
    else {
      const t = R.test, col = (p) => (p >= 85 ? 'pos' : p >= 70 ? 'warn' : 'neg');
      res = `<section class="card"><div class="od-stats">
        <div><small>Today's rules</small><b>${R.now.pct}%</b><small>${gbp(R.now.safe)} a month safe</small></div>
        <div><small>With these changes</small><b class="${t ? col(t.pct) : ''}">${t ? t.pct + '%' : '—'}</b><small>${t ? `${gbp(t.safe)} a month safe` : 'Tick a change above'}</small></div></div>
        ${t ? `<p class="small">${t.pct >= 85 ? 'Your plan copes well: your other pensions and pots carry most of your income.' : t.pct >= 70 ? 'Your plan still mostly works, but less safely. Guardrails or a lower start would help most.' : 'Your plan leans on the State Pension. Keeping more in reserve, or guardrails, would protect it.'}</p>
        <p class="small">Your State Pension: ${R.now.stateFrom ? `from ${R.now.stateFrom}, ${gbp(R.now.stateYear)} a year` : 'none in the plan'} today's rules; ${t.stateFrom ? `from ${t.stateFrom}, ${gbp(t.stateYear)} a year` : 'none'} with these changes (in today's money, first full year).</p>` : ''}
        <p class="small">"${os().conf}% safe" is the most a month that lasts to ${os().age} in ${os().conf} of 100 futures.</p></section>`;
    }
    return `${head('If the State Pension changes')}
      <p class="pad small ip-intro al-first">Test your plan against a less generous State Pension. These are tests, not forecasts: the State Pension age is rising to 67 between 2026 and 2028, with a rise to 68 under review.</p>
      <section class="card od-guard">${Object.keys(STATE_TESTS).map(sw).join('')}</section>
      <a class="card link-card" href="#/odds/defer"><span><b>Delay your State Pension?</b><small>${tcfg().defer ? `In your plan: ${tcfg().defer} year${tcfg().defer === 1 ? '' : 's'} later` : 'A bigger pension later, for less now'}</small></span><span class="chev">›</span></a>
      ${res}
      ${same ? (any ? '<p class="pad bill-ok">✓ These changes are in your plan.</p><button class="wide" data-act="stKeep" data-v="0">Go back to today\'s rules in my plan</button>' : '<p class="pad small">Your plan uses today\'s rules.</p>') : `<button class="primary wide" data-act="stKeep" data-v="1">${any ? 'Keep these in my plan' : 'Go back to today\'s rules in my plan'}</button>`}
      <p class="foot pad">Your plan keeps today's rules unless you keep a change. If you keep one, every plan screen, Will it last? and the safe amount use it. Tried on ${R?.runs?.toLocaleString('en-GB') || 'the same'} futures.</p>`;
  };
  actions.stTog = (el) => { const v = stTry() || Object.fromEntries(Object.keys(STATE_TESTS).map((k) => [k, !!stateTestOf(tcfg().stateTest)[k]])); v[el.dataset.k] = !v[el.dataset.k]; if (el.dataset.k === 'none' && v.none) { v.later = v.cut = v.prices = false; } else if (el.dataset.k !== 'none' && v[el.dataset.k]) v.none = false; sessionStorage.setItem('odState', JSON.stringify(v)); api.render(); };
  actions.stKeep = (el) => {
    const v = el.dataset.v === '1' ? (stTry() || {}) : {};
    const t = Object.fromEntries(Object.keys(STATE_TESTS).filter((k) => v[k]).map((k) => [k, true]));
    saveTarget({ stateTest: Object.keys(t).length ? t : null });
    sessionStorage.removeItem('odState');
    api.toast(Object.keys(t).length ? 'Kept in your plan' : "Your plan uses today's rules again");
  };

  // planning as a couple: your partner's plan on the same futures
  api.partnerOdds = () => get('partnerOdds', base());
  // ---------- Annuity or drawdown?
  const annuityView = () => {
    const T = targetPlan(L(), todayISO(), dobOf(), {});
    if (!T || T.needDob) return `${head('Annuity or drawdown?')}<section class="card"><p class="small">Add your date of birth on Retirement › Pensions first.</p></section>`;
    const pots = (T.srcs || []).filter((x) => x.kind === 'pot' && x.start > 0).sort((a, b) => b.start - a.start);
    if (!pots.length) return `${head('Annuity or drawdown?')}<section class="card"><p class="small">Add a pension pot (not a final salary pension) to compare.</p></section>`;
    const id = pots.some((p) => p.id === sessionStorage.getItem('odAnnPot')) ? sessionStorage.getItem('odAnnPot') : pots[0].id;
    const pot = pots.find((p) => p.id === id);
    const age = Math.floor((Date.parse(T.start) - Date.parse(dobOf())) / (365.25 * 86400000));
    const q = L().settings?.annuityQuote || {};
    const rates = { level: +q.level || annuityRate(age, 'level'), rpi: +q.rpi || annuityRate(age, 'rpi') };
    const R = get('annuity', { ...base(), id, rates, runs: Math.min(400, os().runs) });
    const pick = pots.length > 1 ? `<label class="ip-field"><span>Pot</span><select data-on="change" data-act="odAnnPot" aria-label="Pot to compare">${pots.map((p) => `<option value="${p.id}" ${p.id === id ? 'selected' : ''}>${esc(p.a.name)}</option>`).join('')}</select></label>` : '';
    const rateCard = `<details class="card" data-fold="odAnnRates" ${q.level || q.rpi ? '' : ''}><summary><b>Annuity rates used</b><small class="ip-blk">Level ${rates.level}%, rising with prices ${rates.rpi}% a year at ${age}. ${q.level || q.rpi ? `Your quote${q.date ? ` of ${fmtDate(q.date)}` : ''}.` : `Typical rates on ${fmtDate(ANNUITY_RATES_DATE)}. Tap to enter your own quote.`}</small></summary>
      <p class="small">Per £100 of pot, a year: £100,000 at ${rates.level}% buys ${gbp(rates.level * 100000)} a year. Typical rates are Hargreaves Lansdown's published examples for a healthy person, single life with a 5-year guarantee. Health, smoking, postcode and rates on the day all change yours, so a quote from a broker or MoneyHelper's annuity comparison is better.</p>
      <div class="two"><label class="ip-field"><span>Level, % a year</span><input inputmode="decimal" data-on="change" data-act="odAnnRate" data-k="level" value="${q.level ?? ''}" placeholder="${annuityRate(age, 'level')}"></label>
      <label class="ip-field"><span>Rising with prices, %</span><input inputmode="decimal" data-on="change" data-act="odAnnRate" data-k="rpi" value="${q.rpi ?? ''}" placeholder="${annuityRate(age, 'rpi')}"></label></div>
      ${q.level || q.rpi ? '<button data-act="odAnnRate" data-k="clear">Use typical rates again</button>' : ''}</details>`;
    const intro = `<p class="pad small ip-intro al-first">Using ${esc(pot.a.name)} (about ${short(pot.start)} when your plan starts, at ${age}) to buy an annuity: a guaranteed income for life that can't run out, but can't be changed or passed on. Each way is run on the same futures.</p>`;
    if (!R) return `${head('Annuity or drawdown?')}${intro}${pick}${busy('Comparing each way')}${rateCard}`;
    if (R.error) return `${head('Annuity or drawdown?')}${failed(R)}`;
    const best = Math.max(...R.ways.map((w) => w.pct ?? 0));
    const card = (w) => `<section class="card od-lever ${w.pct === best ? 'od-best' : ''}"><div class="od-lh"><b>${esc(w.name)}</b><span>${w.pct}% last</span></div>
      <div class="od-meter" aria-hidden="true"><i style="width:${w.pct}%"></i></div>
      <p class="small">${w.ann ? `Guaranteed ${gbp(w.ann.monthly)} a month${w.ann.type === 'rpi' ? ', rising with prices' : ', the same each year, so worth less as prices rise'}, from ${gbp(w.ann.buy)} of the pot${w.ann.lump ? ` after ${gbp(w.ann.lump)} taken tax-free into ${esc(w.ann.lumpTo)}` : ''}. ` : 'The pot stays invested and you draw from it as your plan says. '}Typically ${short(w.left)} left at ${os().age} in today's money; ${short(w.leftBad)} in a bad future.</p></section>`;
    return `${head('Annuity or drawdown?')}${intro}${pick}
      <div class="od-levers">${R.ways.map(card).join('')}</div>
      <p class="pad small">Money left matters if you want to leave something: an annuity usually stops when you die (a joint annuity carries on for a partner, at a lower rate; with a guarantee, payments carry on to the end of it).</p>
      ${rateCard}
      <p class="foot pad">Tried on ${R.runs.toLocaleString('en-GB')} futures, buying at the start of your plan. Rates in future years may be higher or lower than today's. A guide, not advice.</p>`;
  };

  // ---------- 2. Every start year
  const yearsView = () => {
    const H = get('history', base());
    if (!H) return `${head('If you\'d retired in…')}${busy('Running every start year')}`;
    if (H.error) return `${head('If you\'d retired in…')}${failed(H)}`;
    if (H.needDob || !H.years.length) return `${head('If you\'d retired in…')}<section class="card"><p class="small">Your plan is longer than the history there is to test it on. Try a lower age to plan to.</p></section>`;
    const pick = +sessionStorage.getItem('odYear') || (H.worst[0]?.year ?? H.years[0].year);
    const y = H.years.find((x) => x.year === pick) || H.years[0];
    const cls = (x) => (x.ok ? 'ok' : x.shortAge > 85 ? 'late' : 'early');
    const pc = (v) => `${v >= 0 ? '+' : '−'}${Math.abs(Math.round(v * 100))}%`;
    const story = y.ok ? `Your plan lasted to ${H.age}, with ${short(y.left)} left in today's money.` : `Money ran short at ${y.shortAge}: your income kept rising with prices while your investments couldn't keep up.`;
    return `${head('If you\'d retired in…')}
      <p class="pad small ip-intro">Your plan, started in every year from ${H.years[0].year} to ${H.years[H.years.length - 1].year}, with what markets and prices actually did next. <b>${H.ok} of ${H.years.length} lasted to ${H.age}.</b></p>
      <section class="card"><div class="od-grid" role="group" aria-label="Start years">${H.years.map((x) => `<button class="${cls(x)} ${x.year === y.year ? 'sel' : ''}" data-act="odYear" data-v="${x.year}" aria-label="${x.year}: ${x.ok ? 'lasted' : `short at ${x.shortAge}`}" aria-pressed="${x.year === y.year}">${String(x.year).slice(2)}</button>`).join('')}</div>
        <div class="od-legend"><span><i class="ok"></i>Lasted</span><span><i class="late"></i>Short after 85</span><span><i class="early"></i>Short by 85</span></div></section>
      <section class="card od-year ${cls(y)}"><div class="od-yh"><b>Retiring in ${y.year}</b><span>${y.ok ? `✓ Lasted to ${H.age}` : `Short at ${y.shortAge}`}</span></div>
        <p class="small">${story}</p>
        <div class="od-facts"><div><small>Shares, first 5 years</small><b>${pc(y.shares5)}</b></div><div><small>Inflation, first 10</small><b>${(y.infl10 * 100).toFixed(1)}% a year</b></div><div><small>Left at ${H.age}</small><b>${short(y.left)}</b></div></div></section>
      ${H.worst.length ? `<h2 class="pad ip-h">The hardest starts</h2><section class="card od-worst">${H.worst.map((w) => `<button data-act="odYear" data-v="${w.year}"><span><b>${w.year}</b><small>Shares ${pc(w.shares5)} over 5 years, inflation ${(w.infl10 * 100).toFixed(1)}% a year</small></span><span class="bad">short at ${w.shortAge}</span></button>`).join('')}</section>` : `<p class="pad bill-ok">✓ Every start year lasted.</p>`}
      <p class="foot pad">Uses UK returns and inflation from ${HIST_FROM} to ${HIST_TO}, so only start years with ${H.len} full years of history after them are shown. In today's money.</p>`;
  };

  // ---------- 3. What improves your odds
  const leversView = () => {
    const V = get('levers', { ...base(), runs: os().runs });
    if (!V) return `${head('What improves your odds')}${busy('Trying each change')}`;
    if (V.error) return `${head('What improves your odds')}${failed(V)}`;
    if (V.needDob) return head('What improves your odds');
    return `${head('What improves your odds')}
      <p class="pad small ip-intro">Your plan lasts in <b>${V.now.pct} of 100</b> futures now. Each change below is tried on its own, on the same futures, so the differences are fair.</p>
      <div class="od-levers">${V.levers.map((x) => `<section class="card od-lever"><div class="od-lh"><b>${esc(x.name)}</b><span class="${x.gain > 0 ? 'up' : x.gain < 0 ? 'down' : ''}">${V.now.pct}% → ${x.pct}%</span></div>
        <div class="od-meter" aria-hidden="true"><i style="width:${Math.min(V.now.pct, x.pct)}%"></i><i class="${x.gain >= 0 ? 'add' : 'lose'}" style="width:${Math.abs(x.gain)}%"></i></div>
        <p class="small">${esc(x.note)} Typically ${short(x.left)} left at ${os().age}${x.left !== V.now.left ? `, ${x.left > V.now.left ? 'up' : 'down'} from ${short(V.now.left)}` : ''}.</p>
        ${x.gain > 0 || x.act === 'guard' ? `<button data-act="odLever" data-a="${x.act}" data-v="${x.value ?? ''}">${x.act === 'guard' ? 'Set up guardrails' : 'Use this'}</button>` : ''}</section>`).join('')}</div>
      <p class="foot pad">Tried on ${V.runs.toLocaleString('en-GB')} futures. "Use this" changes your income plan; you can change it back on the plan's screens.</p>`;
  };

  // ---------- 4. Guardrails
  const guardView = () => {
    const g = os().guard, c = tcfg();
    const floor = g.floor ?? Math.round(c.monthly * 0.9);
    const O = get('odds', { age: os().age, guard: { ...g, on: true, floor } });
    const O0 = get('odds', { age: os().age, guard: { on: false } });
    const sw = (on, act, label) => `<button role="switch" aria-checked="${on}" class="od-switch ${on ? 'on' : ''}" data-act="${act}" aria-label="${label}"><i></i></button>`;
    const stats = !O || !O0 ? busy('Testing the guardrails') : O.error ? failed(O) : `<div class="od-stats">
        <div><small>Chance it lasts</small><b>${O.pct}%</b><small>${O0.pct}% without</small></div>
        <div><small>Years with a cut</small><b>${O.cutYears}</b><small>of ${O.fan.length}, typical future</small></div>
        <div><small>Lowest month, bad case</small><b>${gbp(O.lowMonth)}</b><small>1 in 10 futures</small></div>
        <div><small>Left at ${os().age}, typical</small><b>${short(O.left.p50)}</b><small>${short(O0.left.p50)} without</small></div></div>`;
    const bars = O && !O.error ? (() => {
      const xs = O.badIncome, max = Math.max(...xs.map((x) => Math.max(x.month, x.want)), 1);
      return `<h2 class="pad ip-h">Your income, year by year</h2><p class="pad small">In a bad-case future (1 in 10), in today's money, with guardrails.</p>
        <section class="card"><div class="od-bars" role="img" aria-label="Monthly income each year in a bad case">${xs.map((x) => `<i class="${x.short ? 'short' : x.guarded === 'cut' ? 'cut' : x.guarded === 'up' ? 'up' : ''}" style="height:${Math.max(2, x.month / max * 100).toFixed(0)}%" title="${x.age}: ${gbp(x.month)}"></i>`).join('')}</div>
        <div class="od-axis"><span>${xs[0].age}</span><span>${xs[Math.floor(xs.length / 2)].age}</span><span>${xs[xs.length - 1].age}</span></div>
        <div class="od-legend"><span><i class="ok"></i>Full target</span><span><i class="late"></i>Cut year</span><span><i class="up"></i>Rise</span><span><i class="early"></i>Short</span></div></section>`;
    })() : '';
    return `${head('Guardrails')}
      <p class="pad small ip-intro">Simple rules for bad and good years. When they're on, the odds and your safe amount use them, and the plan shows what to take each April.</p>
      <section class="card od-guard">
        <div class="od-row"><b>Use guardrails</b>${sw(g.on, 'odGuardOn', 'Use guardrails')}</div>
        <div class="od-sub"><b>After a bad year, spend</b><small>A bad year: your investments fell in value</small>
          <div class="ip-stepper"><button data-act="odCut" data-v="-5" aria-label="Smaller cut">−</button><b>${g.cut}% less</b><button data-act="odCut" data-v="5" aria-label="Bigger cut">+</button></div></div>
        <div class="od-sub"><b>Never go below</b><small>In today's money</small>
          <div class="ip-stepper"><button data-act="odFloor" data-v="-5000" aria-label="Lower">−</button><b>${gbp(floor)} a month</b><button data-act="odFloor" data-v="5000" aria-label="Higher">+</button></div></div>
        <div class="od-row"><span><b>After a good run, give yourself a rise</b><small>${g.upPct}% extra in a year when your investments are 20% above where your plan expected</small></span>${sw(g.up, 'odGuardUp', 'Rise after good years')}</div>
      </section>
      <h2 class="pad ip-h">What it does to your plan</h2>
      ${stats}${bars}`;
  };

  // ---------- actions
  actions.odAge = (el) => saveOdds({ age: Math.max(70, Math.min(105, os().age + +el.dataset.v)) });
  actions.odShow = (el) => saveOdds({ show: el.dataset.v });
  actions.odConf = (el) => saveOdds({ conf: +el.dataset.v });
  actions.odUse = (el) => { saveTarget({ monthly: +el.dataset.v }); api.toast(`Your target is now ${gbp(+el.dataset.v)} a month`); };
  actions.odAnnPot = (el) => { sessionStorage.setItem('odAnnPot', el.value); api.render(); };
  actions.odAnnRate = (el) => {
    const q = { ...(L().settings?.annuityQuote || {}) };
    if (el.dataset.k === 'clear') { api.store.apply({ type: 'setSettings', settings: { annuityQuote: null } }); return; }
    const v = parseFloat(String(el.value).replace(/[^\d.]/g, ''));
    if (v > 0 && v < 30) q[el.dataset.k] = +v.toFixed(2); else delete q[el.dataset.k];
    q.date = todayISO();
    api.store.apply({ type: 'setSettings', settings: { annuityQuote: q } });
  };
  actions.odYear = (el) => { sessionStorage.setItem('odYear', el.dataset.v); api.render(); };
  actions.odMix = (el) => saveSrcs((s) => (s.id === el.dataset.id ? { shares: el.value === 'cash' ? 'cash' : +el.value } : null));
  actions.odGuardOn = () => saveOdds({ guard: { on: !os().guard.on } });
  actions.odGuardUp = () => saveOdds({ guard: { up: !os().guard.up } });
  actions.odCut = (el) => saveOdds({ guard: { cut: Math.max(5, Math.min(30, os().guard.cut + +el.dataset.v)) } });
  actions.odFloor = (el) => { const g = os().guard, f = g.floor ?? Math.round(tcfg().monthly * 0.9); saveOdds({ guard: { floor: Math.max(0, f + +el.dataset.v) } }); };
  actions.odLever = (el) => {
    const a = el.dataset.a, v = el.dataset.v;
    if (a === 'guard') { saveOdds({ guard: { on: true } }); location.hash = '#/odds/guard'; return; }
    if (a === 'monthly') saveTarget({ monthly: +v });
    else if (a === 'step') saveTarget({ shape: { kind: 'step', age: 75, later: +v } });
    else if (a === 'reserve') saveSrcs((s) => (s.id === v ? { role: 'off' } : null));
    else if (a === 'useReserve') saveSrcs((s) => (s.id === v ? { role: 'use', how: 'need' } : null));
    else if (a === 'mix') saveSrcs((s) => (!s.cashLike ? { shares: +v } : null));
    api.toast('Your plan has been changed');
  };

  // the chance it lasts now, for the 6 April review (null while it's being worked out)
  api.oddsJob = (job, args) => get(job, { ...base(), ...args });
  api.oddsWith = (extra) => get('odds', { ...base(), ...extra });
  api.oddsNow = () => { const O = get('odds', base()); return O && !O.error && !O.needDob ? O : null; };
  // the link from the income plan
  api.oddsLink = () => `<a class="card link-card ip-primary" href="#/odds"><span><b>Will it last?</b><small>The chance your plan lasts, tested on real UK markets since ${HIST_FROM}</small></span><span class="chev">›</span></a>`;
}
