// How complete is your plan? Each gap is worth points for how much it could change the plan's answers,
// not how much work it is. Gaps that don't apply (no final salary pension, not planning as a couple)
// are left out, and the rest scaled to 100.
import { pensionSummary, pensionAccounts, kindOf } from './pension.js';
import { taxYearOf, toBase } from './ledger.js';
import { coupleOn, coupleSettings, partnerName } from './couple.js';

const DAY = 86400000;
export function planScore(L, today) {
  const s = L.settings || {}, pt = s.penTarget || {};
  const dob = s.dob && !/^\d{4}$/.test(String(s.dob)) ? s.dob : null;
  const items = [];
  const add = (id, name, pts, done, why, href) => items.push({ id, name, pts, done: !!done, why, href });
  add('dob', 'Date of birth', 12, dob, 'Every age and date in the plan comes from it.', '#/pensions');
  const P = dob ? pensionSummary(L, today, dob) : { pots: [], finals: [], states: [], list: [] };
  add('pensions', 'Every pension added', 10, P.list.length, 'Add each pension, even small old ones.', '#/pensions');
  // pot values: worth more the bigger the share of your pots that is out of date
  const total = P.pots.reduce((t, x) => t + toBase(L, x.value || 0, x.cur), 0);
  const old = P.pots.filter((x) => !x.last || (Date.parse(today) - Date.parse(x.last.date)) / DAY > 365);
  if (P.pots.length) {
    if (!old.length) add('values', 'Pension values up to date', 12, true, '', '#/pensions');
    for (const x of old) {
      const sh = total ? toBase(L, x.value || 0, x.cur) / total : 1 / P.pots.length;
      const months = x.last ? Math.round((Date.parse(today) - Date.parse(x.last.date)) / DAY / 30.4) : null;
      add('val:' + x.a.id, `Update ${x.a.name}'s value`, Math.max(2, Math.round(12 * sh)), false, `${months != null ? `Last valued ${months} months ago` : 'No value yet'}. It's ${Math.round(sh * 100)}% of your pots, so it moves every answer.`, `#/pension/${x.a.id}`);
    }
  }
  const st = P.states;
  add('state', 'Your State Pension forecast', 8, st.length && st.every((x) => x.last), st.length ? 'The plan is assuming the full amount. Your forecast is at gov.uk/check-state-pension.' : 'Add your State Pension, with your forecast from gov.uk/check-state-pension.', st.length ? `#/pension/${st[0].a.id}` : '#/pensions');
  if (P.finals.length) {
    const yr = taxYearOf(today);
    const fresh = P.finals.every((x) => x.last && taxYearOf(x.last.date) >= yr - 1);
    add('db', 'Final salary pension statement, this year or last', 8, fresh, 'Its yearly amount and start date drive the plan from day one.', `#/pension/${P.finals[0].a.id}`);
  }
  add('target', 'Income target', 10, pt.monthly != null || pt.guided, 'What you want to spend each month, after tax.', '#/target');
  add('costs', 'Costs plan, from your spending', 8, s.costPlan?.lines?.length || (pt.oneOffs || []).length, 'Check your target against what you actually spend.', '#/costs');
  const inv = Object.values(pt.sources || {}).some((x) => x && x.shares != null);
  add('mix', 'How your investments are invested', 5, inv, 'Will it last? is guessing 60% shares.', '#/odds');
  add('order', 'Order of pots', 4, (pt.order || []).length || Object.values(pt.sources || {}).some((x) => x && x.role), 'Which pot is used first, and which kept in reserve.', '#/target/guide');
  add('tax', 'Tax band and Scottish setting', 3, s.scottish != null || s.taxBand, 'So tax on your income is worked out right.', '#/settings');
  add('life', 'Your sex and health for life expectancy', 3, s.life?.sex, 'Women live about two and a half years longer on average.', '#/odds');
  const odds = s.odds || {};
  add('guard', 'Guardrails decided', 3, odds.guard && 'on' in odds.guard, 'Whether to spend a little less after bad years.', '#/odds/guard');
  add('estate', 'Your estate: home and gifts', 4, s.estate && Object.keys(s.estate).length, 'For inheritance tax and what you leave.', '#/estate');
  if (coupleOn(L)) {
    const c = coupleSettings(L), nm = partnerName(L) || 'your partner';
    const has = pensionAccounts(L, { partner: true }).length;
    add('couple', `Plan as a couple: ${nm}'s details and pensions`, 8, c.dob && c.monthly && has, `${nm}'s date of birth, spending and pensions.`, '#/couple');
  }
  // the April review: due once a plan has started or is about to
  const y = taxYearOf(today), reviews = s.planReviews || [];
  if (dob) {
    add('review', 'Your 6 April review', 3, reviews.some((r) => r.ty === y), `For ${y}/${String((y + 1) % 100).padStart(2, '0')}: check last year against the plan, and set this year's.`, '#/target/review');
  }
  const sum = items.reduce((t, x) => t + x.pts, 0) || 1;
  for (const x of items) x.pts = Math.max(1, Math.round((x.pts / sum) * 100));
  const got = items.filter((x) => x.done).reduce((t, x) => t + x.pts, 0);
  const pct = Math.min(100, items.every((x) => x.done) ? 100 : Math.min(99, got));
  const todo = items.filter((x) => !x.done).sort((a, b) => b.pts - a.pts);
  return { pct, todo, done: items.filter((x) => x.done), items };
}
// remembered once a month, so the screen can say "up from 71% last month"
export function scoreHistory(L, today, pct) {
  const h = L.settings?.scoreLog || [];
  const m = today.slice(0, 7);
  const prev = [...h].reverse().find((x) => x.m < m) || null;
  const need = !h.length || h[h.length - 1].m !== m || h[h.length - 1].pct !== pct;
  return { prev, need, next: need ? [...h.filter((x) => x.m !== m), { m, pct }].slice(-24) : h };
}
