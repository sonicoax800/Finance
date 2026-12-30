// Planning as a couple: a partner's own plan beside yours, the household together, and what happens if one of you dies.
// Everything here is hidden unless settings.couple.on. Amounts in pence.
import { targetPlan, tyLabel } from './target.js';
import { pensionAccounts, kindOf } from './pension.js';
import { toBase, currencyOf } from './ledger.js';
import { valueOf } from './invest.js';

export const coupleOn = (L) => !!L.settings?.couple?.on;
export const coupleSettings = (L) => ({ name: '', dob: null, married: true, monthly: 0, retireAge: null, other: 0, ...(L.settings?.couple || {}) });
export const partnerName = (L) => (coupleSettings(L).name || '').trim() || 'Your partner';
export const OWNERS = { me: 'You', partner: 'Partner', joint: 'Joint' };
export const ownerOf = (a) => (a.owner === 'partner' || a.owner === 'joint' ? a.owner : 'me');
// a share of an account that is yours, for tax and inheritance
export const myShare = (L, a) => (!coupleOn(L) ? 1 : a.owner === 'partner' ? 0 : a.owner === 'joint' ? 0.5 : 1);

// The ledger as your partner's plan sees it: only their accounts, their date of birth and their income target
export function partnerView(L) {
  const c = coupleSettings(L);
  const s = L.settings || {};
  return {
    ...L,
    accounts: L.accounts.filter((a) => a.owner === 'partner').map((a) => ({ ...a, owner: undefined })),
    settings: {
      ...s, couple: undefined, dob: c.dob,
      penTarget: { ...(c.target || {}), monthly: c.monthly || 0, guided: true, sources: c.target?.sources || {}, order: c.target?.order || [], oneOffs: [] },
      penPlan: { ...(s.penPlan || {}), ...(c.retireAge ? { retireAge: +c.retireAge } : {}) },
      income: c.income || {}, taxBand: c.taxBand || s.taxBand,
    },
  };
}

// Their accounts, plus half of joint ones, for inheritance tax
export function partnerAssets(L, today) {
  let total = 0, home = 0;
  for (const a of L.accounts) {
    if (a.closed || (a.owner !== 'partner' && a.owner !== 'joint')) continue;
    const f = a.owner === 'joint' ? 0.5 : 1;
    if (a.type === 'pension' && (kindOf(a) !== 'dc' || today < '2027-04-06')) continue;
    const v = Math.round(toBase(L, valueOf(L, a.id, today), currencyOf(L, a.id)) * f);
    total += v;
    if (a.type === 'property' && a.home !== false && !a.property?.let) home += v;
  }
  return { total, home };
}

const realMonth = (r) => (r ? Math.round(r.net / 12 / r.k / Math.max(r.frac, 0.01)) : 0);
const invested = (r) => (r ? Object.values(r.bal || {}).reduce((t, v) => t + v, 0) : 0);

// Your plan and theirs, year by year, with the household total and a tax tip
export function household(L, today, dob) {
  const c = coupleSettings(L);
  const me = targetPlan(L, today, dob, {});
  const P = partnerView(L);
  const them = c.dob ? targetPlan(P, today, c.dob, {}) : { needDob: true };
  if (me.needDob) return { needDob: true };
  const byY = new Map((them.rows || []).map((r) => [r.y, r]));
  const years = me.rows.map((r) => {
    const t = byY.get(r.y);
    return { y: r.y, label: tyLabel(r.y), age: r.age, theirAge: t?.age ?? null, me: realMonth(r), them: realMonth(t), total: realMonth(r) + realMonth(t), rMe: r, rThem: t || null };
  });
  // tax tip: a year where one of you pays 40% and the other has basic-rate room and a pot to draw from
  let tip = null;
  for (const x of years) {
    const a = x.rMe, b = x.rThem;
    if (!a || !b || x.rMe.frac < 0.9) continue;
    const roomB = Math.max(0, (b.limit || 0) - (b.other || 0) - (b.savingsIncome || 0));
    const roomA = Math.max(0, (a.limit || 0) - (a.other || 0) - (a.savingsIncome || 0));
    const potB = (them.srcs || []).some((s) => s.kind === 'pot' && (b.bal?.[s.id] || 0) > 0);
    const potA = (me.srcs || []).some((s) => s.kind === 'pot' && (a.bal?.[s.id] || 0) > 0);
    if (a.over > 100000 && roomB > 100000 && potB) { const amt = Math.min(a.over, roomB); tip = { y: x.y, label: x.label, from: 'me', amount: amt, saving: Math.round(amt * 0.2) }; break; }
    if (b.over > 100000 && roomA > 100000 && potA) { const amt = Math.min(b.over, roomA); tip = { y: x.y, label: x.label, from: 'them', amount: amt, saving: Math.round(amt * 0.2) }; break; }
  }
  return { me, them, years, tip, name: partnerName(L), needPartnerDob: !c.dob };
}

// If one of you dies at an age (yours, or theirs): the survivor's income afterwards, in today's money a month
export function survivor(L, today, dob, H, who, atAge) {
  const c = coupleSettings(L);
  const row = H.years.find((x) => (who === 'me' ? x.age : x.theirAge) >= atAge) || H.years[H.years.length - 1];
  if (!row) return null;
  const dead = who === 'me' ? row.rMe : row.rThem, alive = who === 'me' ? row.rThem : row.rMe;
  const deadPlan = who === 'me' ? H.me : H.them;
  const k = row.rMe.k || 1;
  // a final salary pension's spouse's share, from the pension's own setting
  const deadL = who === 'me' ? L : partnerView(L);
  const dbs = pensionAccounts(deadL).filter((a) => kindOf(a) === 'db');
  const spousePct = dbs.length ? dbs.reduce((t, a) => t + (parseFloat(a.pension?.spouse) || 0), 0) / dbs.length : 0;
  const spouseDb = dead ? Math.round((dead.db || 0) * spousePct / 100 / 12 / k / Math.max(dead.frac, 0.01)) : 0;
  // what's left of their pots and savings passes to the survivor, spread to the survivor's end age
  const left = invested(dead);
  const survivorAge = who === 'me' ? row.theirAge : row.age;
  const endAge = (deadPlan?.untilAge) || 95;
  const deadAge = who === 'me' ? row.age : row.theirAge;
  // spread over the longer of the survivor's years and what the plan had left, so it isn't spent too fast
  const yearsLeft = Math.max(1, endAge - (survivorAge ?? endAge - 10), endAge - (deadAge ?? endAge - 10));
  const passed = Math.round(left / yearsLeft / 12 / k);
  const own = alive ? realMonth(alive) : 0;
  return {
    label: row.label, age: who === 'me' ? row.age : row.theirAge, survivorAge,
    before: row.total, own, spouseDb, spousePct: Math.round(spousePct), passed, left: Math.round(left / k), yearsLeft,
    after: own + spouseDb + passed, married: c.married !== false,
  };
}
