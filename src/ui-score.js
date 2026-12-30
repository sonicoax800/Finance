// Retirement › Plan › How complete is your plan? (#/target/score) and its card on the plan
import { todayISO } from './ledger.js';
import { planScore, scoreHistory } from './score.js';
import { STATE_TESTS, stateTestOf, targetSettings } from './target.js';

export function installScore(api) {
  const { esc } = api;
  const L = () => api.L;
  const score = () => {
    const S = planScore(L(), todayISO());
    const H = scoreHistory(L(), todayISO(), S.pct);
    if (H.need && !api.store.readOnly) setTimeout(() => { try { api.store.apply({ type: 'setSettings', settings: { scoreLog: H.next }, noUndo: true, noAudit: true }); } catch { /* read-only */ } }, 0);
    return { ...S, prev: H.prev };
  };
  api.scoreCard = () => {
    const t = stateTestOf(targetSettings(L()).stateTest), on = Object.keys(STATE_TESTS).filter((k) => t[k]);
    const st = on.length ? `<a class="notice" href="#/odds/state"><b>State Pension test in your plan: ${on.map((k) => STATE_TESTS[k].toLowerCase()).join(', ')}</b><span>Change</span></a>` : '';
    const d = targetSettings(L()).draw;
    const dw = d && d.kind === 'pct' ? `<a class="notice" href="#/odds/ways"><b>Taking ${d.pct ?? 4}% of your pots each year, not a set target</b><span>Change</span></a>` : d && d.kind === 'years' ? `<a class="notice" href="#/odds/ways"><b>Spreading your pots over your remaining years, not a set target</b><span>Change</span></a>` : '';
    const S = planScore(L(), todayISO());
    if (S.pct >= 100) return st + dw;
    const next = S.todo[0];
    return `${st}${dw}<a class="card link-card sc-card" href="#/target/score"><span class="sc-ring" aria-hidden="true" style="--p:${S.pct}"><b>${S.pct}%</b></span><span class="sc-txt"><b>Your plan is ${S.pct}% complete</b><small>Next: ${esc(next.name)}, +${next.pts} points</small></span><span class="chev">›</span></a>`;
  };
  api.scoreView = () => {
    const S = score();
    const head = `<header><a href="#/target" class="back">‹ Plan</a><a class="link" href="#/help/score">Help</a></header><h1 class="pad">How complete is your plan?</h1><p class="pad al-sub">The more it knows, the better its answers</p>`;
    const up = S.prev && S.prev.pct !== S.pct ? `${S.pct > S.prev.pct ? 'Up' : 'Down'} from ${S.prev.pct}% last month. ` : '';
    return `${head}
      <section class="card sc-top al-first"><div class="sc-big"><span>Your plan</span><b>${S.pct}%</b></div>
        <div class="od-meter" aria-hidden="true"><i style="width:${S.pct}%"></i></div>
        <p class="small">${up}${S.todo.length ? `${S.todo.length} thing${S.todo.length === 1 ? '' : 's'} left, biggest first.` : 'Everything the plan needs is there.'}</p></section>
      ${S.todo.length ? `<h2 class="pad ip-h">Do next</h2><section class="card sc-list">${S.todo.map((x) => `<a href="${x.href}" class="sc-item"><span><b>${esc(x.name)}</b><small>${esc(x.why)}</small></span><i>+${x.pts}</i></a>`).join('')}</section>` : ''}
      ${S.done.length ? `<h2 class="pad ip-h">Done</h2><section class="card"><ul class="sc-done">${S.done.map((x) => `<li>✓ ${esc(x.name)}</li>`).join('')}</ul></section>` : ''}
      <p class="foot pad">Points reflect how much each gap could change your plan's answers, not how much work it is. Shown as a card on Retirement › Plan until you reach 100%.</p>`;
  };
}
