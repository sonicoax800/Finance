// What your charges cost, how spread out your money is, and refunds you're waiting for.
// All worked out on the device from what's already in your file.
import { toBase, currencyOf, accountById } from './ledger.js';
import { valueOf, holdings } from './invest.js';
import { targetPlan } from './target.js';
import { pensionAccounts, kindOf } from './pension.js';
import { lookThrough } from './funds.js';
import { payeeWords } from './bankimport.js';

const DAY = 86400000;
const sumOf = (xs, f) => xs.reduce((t, x) => t + f(x), 0);

// ---------- charges
// The fund charge of an account from its holdings' ongoing charges, where the factsheet figure is entered
export function fundCharge(L, id, today) {
  let v = 0, w = 0;
  for (const h of holdings(L, id, today)) {
    if (!(h.value > 0) || !h.sec) continue;
    v += h.value;
    if (h.sec.ocf != null) w += h.value * h.sec.ocf;
  }
  const known = v ? sumOf(holdings(L, id, today).filter((h) => h.value > 0 && h.sec?.ocf != null), (h) => h.value) / v : 0;
  return v && known ? { pct: w / (v * known), known } : null;
}
export function chargesReport(L, today, dob) {
  const T = targetPlan(L, today, dob, {});
  if (!T || T.needDob) return { needDob: true };
  const rows = (T.srcs || []).filter((s) => !s.cashLike || s.charge > 0).map((s) => {
    const now = s.now || 0, pct = s.charge || 0;
    return { id: s.id, name: s.a.name, kind: s.kind, pct, now, year: Math.round(now * pct / 100), plan: Math.round((s.chargesBefore || 0) + (s.chargesReal || 0)), fund: s.a.type === 'pension' && !holdings(L, s.id, today).length ? null : fundCharge(L, s.id, today) };
  }).sort((a, b) => b.year - a.year);
  const invested = sumOf(rows, (r) => r.now), year = sumOf(rows, (r) => r.year), plan = sumOf(rows, (r) => r.plan);
  const finals = pensionAccounts(L).filter((a) => kindOf(a) === 'db').map((a) => a.name);
  // the same plan with everything at 0.40%: what charges would be, for the comparison
  const low = 0.4;
  const T2 = targetPlan(L, today, dob, { chargeOver: Object.fromEntries(rows.map((r) => [r.id, Math.min(r.pct, low)])) });
  const planLow = sumOf(T2.srcs || [], (s) => (rows.some((r) => r.id === s.id) ? (s.chargesBefore || 0) + (s.chargesReal || 0) : 0));
  const worst = rows.find((r) => r.pct > 0.6 && r.now > 1000000) || null;
  return { rows, invested, year, plan, planLow: Math.round(planLow), low, pct: invested ? (year / invested) * 100 : 0, finals, worst, untilAge: T.untilAge, leftNow: T.leftReal, leftLow: T2.leftReal };
}

// ---------- spread
// Banks that share one banking licence, so savings protection (£120,000 per person) covers them together.
// Only groups we're sure of; you can set the group on each account too.
export const BANK_GROUPS = [
  ['Lloyds Banking Group', /\b(lloyds|halifax|bank of scotland|birmingham midshires|intelligent finance)\b/i],
  ['HSBC UK', /\b(hsbc|first ?direct|m ?& ?s bank|marks (and|&) spencer)\b/i],
  ['Santander UK', /\b(santander|cahoot)\b/i],
];
export const FSCS_LIMIT = 12000000;
export function bankGroup(a) {
  if (a.group) return a.group;
  const hay = `${a.institution || ''} ${a.name || ''}`;
  for (const [g, re] of BANK_GROUPS) if (re.test(hay)) return g;
  return (a.institution || a.name || '').trim() || 'Not known';
}
const CASH_TYPES = ['current', 'savings', 'cash'];
const isCash = (L, a, today) => CASH_TYPES.includes(a.type) || (a.type === 'isa' && !holdings(L, a.id, today).length);
export function spreadChecks(L, today) {
  const out = [];
  const couple = !!L.settings?.couple?.on;
  // 1. cash with one banking group
  const groups = new Map();
  for (const a of L.accounts) {
    if (a.closed || !isCash(L, a, today) || (couple && a.owner === 'partner')) continue;
    const v = toBase(L, valueOf(L, a.id, today), currencyOf(L, a.id)) * (couple && a.owner === 'joint' ? 0.5 : 1);
    if (v <= 0) continue;
    const g = bankGroup(a), x = groups.get(g) || { name: g, value: 0, accounts: [] };
    x.value += v; x.accounts.push(a.name); groups.set(g, x);
  }
  const big = [...groups.values()].sort((a, b) => b.value - a.value);
  for (const g of big) {
    if (g.value <= FSCS_LIMIT * 0.85) break;
    const over = g.value - FSCS_LIMIT;
    out.push({ id: 'cash:' + g.name, level: over > 0 ? 'high' : 'medium', title: over > 0 ? 'Cash above the protection limit' : 'Cash near the protection limit',
      body: `${pounds(g.value)} with ${g.name}. Only ${pounds(FSCS_LIMIT)} per person, per banking group, is protected if a bank fails.${over > 0 ? ` ${pounds(over)} isn't.` : ''}`, where: g.accounts.join(', '), href: '#/' });
  }
  // 2–4. companies, single shares and countries, through what your funds hold
  const LT = lookThrough(L, today);
  if (LT.total > 0) {
    const top = LT.companies[0];
    if (top) out.push({ id: 'company', level: top.pct > 10 ? 'high' : top.pct > 5 ? 'medium' : 'low', title: 'Biggest company you own',
      body: `${top.name} is about ${top.pct.toFixed(1)}% of what you have invested${top.via.length === 1 && top.via[0] === 'Your shares' ? ', as a share you hold directly' : top.via.length ? `, through ${top.via.filter((v) => v !== 'Your shares').slice(0, 2).join(' and ')}${top.via.includes('Your shares') ? ' and as a share you hold' : ''}` : ''}.${top.pct <= 5 ? ' Usually fine below 5%.' : ''}`, where: 'Inside your funds', href: '#/funds' });
    // single shares among the shares you hold directly
    const direct = [];
    for (const a of L.accounts) if (!a.closed) for (const h of holdings(L, a.id, today)) if (h.units > 0 && h.sec && ['share', 'trust'].includes(h.sec.kind)) direct.push({ sec: h.sec, v: toBase(L, h.value, currencyOf(L, a.id)) });
    const by = new Map(); for (const d of direct) by.set(d.sec.id, { sec: d.sec, v: (by.get(d.sec.id)?.v || 0) + d.v });
    const dTotal = sumOf([...by.values()], (x) => x.v);
    const one = [...by.values()].sort((a, b) => b.v - a.v)[0];
    if (one && by.size > 1 && one.v / dTotal > 0.2 && one.v > 500000) out.push({ id: 'share', level: one.v / LT.total > 0.1 ? 'high' : 'medium', title: 'One share',
      body: `${one.sec.name} is ${pounds(one.v)}: ${Math.round((one.v / dTotal) * 100)}% of the shares you hold directly, and ${((one.v / LT.total) * 100).toFixed(1)}% of everything you have invested.`, where: 'Investments › Holdings', href: '#/shares' });
    const reg = LT.regions.filter((r) => r.name !== 'Not known'), known = sumOf(reg, (r) => r.value);
    if (reg.length && known > LT.total * 0.5) {
      const r = reg[0], p = (r.value / known) * 100;
      if (p > 50) out.push({ id: 'region', level: 'medium', title: 'One part of the world', body: `${Math.round(p)}% of your investments, where known, are in ${r.name}.${/uk|united kingdom/i.test(r.name) ? ' The UK is about 4% of world markets: many UK investors choose more, but it\'s worth knowing it\'s a choice.' : ''}`, where: 'Inside your funds › Regions', href: '#/funds' });
    }
  }
  // 5. one pension provider
  const pots = pensionAccounts(L).filter((a) => kindOf(a) === 'dc' && !a.closed);
  if (pots.length > 1) {
    const pm = new Map();
    for (const a of pots) { const k = (a.institution || a.name).trim(); pm.set(k, (pm.get(k) || 0) + toBase(L, valueOf(L, a.id, today), currencyOf(L, a.id))); }
    const tot = sumOf([...pm.values()], (v) => v), [name, v] = [...pm.entries()].sort((a, b) => b[1] - a[1])[0];
    if (tot && v / tot > 0.5) out.push({ id: 'provider', level: 'low', title: 'One pension provider', body: `${Math.round((v / tot) * 100)}% of your pension pots are with ${name}. Worth knowing if you're thinking of combining them.`, where: 'Retirement › Pensions', href: '#/pensions' });
  }
  const rank = { high: 0, medium: 1, low: 2 };
  return out.sort((a, b) => rank[a.level] - rank[b.level]);
}
const pounds = (p) => '£' + Math.round(p / 100).toLocaleString('en-GB');

// ---------- refunds
// A refund you're expecting is kept on the original transaction: t.refund = { amount, by, at, got }.
// It's matched by money coming into the same account from a payee with the same name, within 10%.
export function refunds(L, today) {
  const used = new Set(), waiting = [], arrived = [];
  const marked = L.transactions.filter((t) => t.refund && !t.refund.off).sort((a, b) => a.date.localeCompare(b.date));
  for (const t of marked) {
    const r = t.refund, want = Math.abs(r.amount || t.amount);
    let match = null;
    if (r.got) match = r.got === true ? null : L.transactions.find((x) => x.id === r.got) || null;
    if (!r.got) {
      const words = new Set(payeeWords(t.payee || ''));
      match = L.transactions.find((x) => !used.has(x.id) && x.id !== t.id && x.account === t.account && x.amount > 0 && x.date >= (r.at || t.date) && !x.to
        && Math.abs(x.amount - want) <= want * 0.1 && payeeWords(x.payee || '').some((w) => words.has(w))) || null;
    }
    if (match) used.add(match.id);
    const late = !match && !r.got && r.by && r.by < today ? Math.round((Date.parse(today) - Date.parse(r.by)) / DAY) : 0;
    const row = { t, want, by: r.by, match, late, account: accountById(L, t.account)?.name || '', days: Math.round((Date.parse(today) - Date.parse(r.at || t.date)) / DAY) };
    if (match || r.got) { const d = match?.date || r.gotAt || today; if (Date.parse(today) - Date.parse(d) < 60 * DAY) arrived.push(row); }
    else waiting.push(row);
  }
  return { waiting, arrived: arrived.reverse(), late: waiting.filter((x) => x.late > 0) };
}

// Money coming in that looks like a refund of a recent payment: the same payee paid in the last 90 days,
// within 10% of that payment, not already marked or linked. Pay, transfers, regular money in and money
// in from a payee who pays in often are left alone, and so is anything you've said isn't a refund.
export function refundAsks(L, today, { days = 30 } = {}) {
  const since = new Date(Date.parse(today) - days * DAY).toISOString().slice(0, 10);
  const linked = new Set(L.transactions.filter((t) => t.refund && typeof t.refund.got === 'string').map((t) => t.refund.got));
  const rf = refunds(L, today);
  for (const r of [...rf.arrived, ...rf.waiting]) if (r.match) linked.add(r.match.id);
  const dismissed = new Set(L.dismissed || []);
  const cats = new Map(L.categories.map((c) => [c.id, c]));
  const incomeCat = (id) => { const c = cats.get(id); return c && (/salary|pay|pension|income|dividend|interest|benefit|rent/i.test(c.name) || ['salary', 'pension', 'dividend', 'interest', 'rental', 'benefit'].includes(c.tax)); };
  const schedPayees = new Set(L.schedules.filter((s) => (s.template?.amount || 0) > 0).map((s) => (s.template.payee || '').toLowerCase()));
  const ins = new Map();
  for (const t of L.transactions) if (t.amount > 0 && !t.to && !t.inv) { const k = `${t.account}|${(t.payee || '').toLowerCase()}`; ins.set(k, (ins.get(k) || 0) + 1); }
  const out = [], usedPay = new Set();
  const cand = L.transactions.filter((x) => x.amount > 0 && x.date >= since && x.date <= today && !x.to && !x.inv && !x.refundOf && !x.split
    && !linked.has(x.id) && !dismissed.has('rfask:' + x.id) && !incomeCat(x.category) && !schedPayees.has((x.payee || '').toLowerCase())
    && (ins.get(`${x.account}|${(x.payee || '').toLowerCase()}`) || 0) < 3).sort((a, b) => b.date.localeCompare(a.date));
  for (const x of cand) {
    const words = new Set(payeeWords(x.payee || ''));
    if (!words.size) continue;
    const from = new Date(Date.parse(x.date) - 90 * DAY).toISOString().slice(0, 10);
    const pay = L.transactions.filter((t) => t.account === x.account && t.amount < 0 && !t.to && !t.inv && t.date >= from && t.date <= x.date && !usedPay.has(t.id)
      && !(t.refund && t.refund.got) && Math.abs(-t.amount - x.amount) <= -t.amount * 0.1 && payeeWords(t.payee || '').some((w) => words.has(w)))
      .sort((a, b) => Math.abs(-a.amount - x.amount) - Math.abs(-b.amount - x.amount) || b.date.localeCompare(a.date))[0];
    if (!pay) continue;
    usedPay.add(pay.id);
    out.push({ x, pay, account: accountById(L, x.account)?.name || '' });
  }
  return out;
}
// the changes for "yes, it's a refund of that payment"
export function refundLinkOps(L, x, pay, today) {
  const r = pay.refund || {};
  return [
    { type: 'upsertTxn', txn: { ...pay, refund: { ...r, amount: r.amount || -pay.amount, at: r.at || pay.date, got: x.id, gotAt: x.date } } },
    { type: 'upsertTxn', txn: { ...x, refundOf: pay.id, category: pay.category ?? x.category } },
  ];
}
