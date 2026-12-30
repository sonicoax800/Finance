// Inside your funds: the companies, regions and industries your funds hold, and your return against an index.
// Fund contents (sec.look) come from a fetch by code, or are typed in from a fund's factsheet. Amounts in pence.
import { toBase, currencyOf, categoryTax, parts } from './ledger.js';
import { holdings, valueOf } from './invest.js';
import { HIST_FROM, HIST_TO, SHARES, GILTS, CASH } from './history-uk.js';

export const REGIONS = ['UK', 'North America', 'Europe', 'Japan', 'Asia Pacific', 'Emerging markets', 'Other'];
const INV_TYPES = ['isa', 'investment', 'pension'];
const norm = (s) => String(s || '').toLowerCase().replace(/&/g, ' and ').replace(/\b(plc|ltd|limited|inc|corp|corporation|co|ord|ordinary|shares?|class [a-z]|adr|group|holdings?|the)\b/g, ' ').replace(/[^a-z0-9]+/g, ' ').trim();
const regionOf = (sec) => sec.region || (/\.(LON|L|LSE)$/i.test(sec.ticker || '') || /^GB/i.test(sec.isin || '') ? 'UK' : sec.ticker && !/\./.test(sec.ticker) ? 'North America' : 'Other');

// Every holding across your investment accounts, opened up where its contents are known
export function lookThrough(L, today) {
  const comp = new Map(), regions = new Map(), sectors = new Map();
  let total = 0, unknown = 0;
  const unknownFunds = [];
  const add = (m, k, v) => m.set(k, (m.get(k) || 0) + v);
  for (const a of L.accounts) {
    if (a.closed || !INV_TYPES.includes(a.type)) continue;
    for (const h of holdings(L, a.id, today)) {
      if (!(h.units > 0) || !h.sec) continue;
      const v = toBase(L, h.value, currencyOf(L, a.id));
      if (v <= 0) continue;
      total += v;
      const sec = h.sec, look = sec.look;
      const direct = sec.kind === 'share' || sec.kind === 'trust';
      if (direct) {
        const k = norm(sec.name);
        const c = comp.get(k) || { name: sec.name, value: 0, via: new Set() };
        c.value += v; c.via.add('Your shares'); comp.set(k, c);
        add(regions, regionOf(sec), v); add(sectors, sec.sector || 'Not known', v);
        continue;
      }
      if (!look || !(look.holdings?.length || look.regions)) { unknown += v; unknownFunds.push({ sec, value: v }); add(regions, 'Not known', v); add(sectors, 'Not known', v); continue; }
      let inTop = 0;
      for (const x of look.holdings || []) {
        const share = Math.max(0, +x.pct || 0) / 100;
        if (!share) continue;
        inTop += share;
        const k = norm(x.name);
        const c = comp.get(k) || { name: x.name, value: 0, via: new Set() };
        c.value += v * share; c.via.add(sec.name); comp.set(k, c);
      }
      const rs = look.regions || {}, rsum = Object.values(rs).reduce((t, p) => t + (+p || 0), 0);
      if (rsum > 0) for (const [r, p] of Object.entries(rs)) add(regions, r, v * (+p || 0) / rsum); else add(regions, 'Not known', v);
      const ss = look.sectors || {}, ssum = Object.values(ss).reduce((t, p) => t + (+p || 0), 0);
      if (ssum > 0) for (const [r, p] of Object.entries(ss)) add(sectors, r, v * (+p || 0) / ssum); else add(sectors, 'Not known', v);
      void inTop;
    }
  }
  const pct = (v) => (total ? (v / total) * 100 : 0);
  const companies = [...comp.values()].map((c) => ({ name: c.name, value: Math.round(c.value), pct: pct(c.value), via: [...c.via] })).sort((a, b) => b.value - a.value);
  const list = (m) => [...m.entries()].map(([name, v]) => ({ name, value: Math.round(v), pct: pct(v) })).sort((a, b) => (a.name === 'Not known') - (b.name === 'Not known') || b.value - a.value);
  return { total, unknown, unknownFunds, companies, regions: list(regions), sectors: list(sectors), multi: companies.filter((c) => c.via.length > 1).sort((a, b) => b.value - a.value) };
}

// Turn pasted factsheet lines ("Apple 4.2%", "Unilever, 3.1") into holdings
export function parseHoldings(text) {
  const out = [];
  for (const line of String(text || '').split(/\n|;/)) {
    const m = line.match(/^\s*(.+?)[\s,:\t]+(\d+(?:\.\d+)?)\s*%?\s*$/);
    if (m && +m[2] > 0 && +m[2] <= 100) out.push({ name: m[1].replace(/[,\t]+$/, '').trim(), pct: +m[2] });
  }
  return out;
}

// Your yearly return on investment accounts (calendar years), allowing for money paid in and taken out
export function yearlyReturns(L, today) {
  const accts = L.accounts.filter((a) => !a.closed && ['isa', 'investment'].includes(a.type));
  if (!accts.length) return [];
  const ids = new Set(accts.map((a) => a.id));
  const first = L.transactions.filter((t) => ids.has(t.account) || ids.has(t.to)).map((t) => t.date).sort()[0];
  if (!first) return [];
  const val = (iso) => accts.reduce((t, a) => t + toBase(L, valueOf(L, a.id, iso), currencyOf(L, a.id)), 0);
  const out = [];
  const y0 = +first.slice(0, 4), yN = +today.slice(0, 4);
  for (let y = y0; y <= yN; y++) {
    const from = `${y - 1}-12-31`, to = y === yN ? today : `${y}-12-31`;
    const span = (Date.parse(to) - Date.parse(from)) / 86400000;
    const V0 = val(from), V1 = val(to);
    let F = 0, W = 0;
    for (const t of L.transactions) {
      if (t.date <= from || t.date > to) continue;
      let f = 0;
      if (t.to) {
        const inA = ids.has(t.account), inB = ids.has(t.to);
        if (inA && !inB) f = -Math.abs(toBase(L, t.amount, currencyOf(L, t.account)));
        else if (inB && !inA) f = Math.abs(toBase(L, t.toAmount ?? t.amount, currencyOf(L, t.to)));
      } else if (ids.has(t.account)) {
        const act = t.inv?.action;
        if (act === 'sharesIn' || act === 'sharesOut') f = (act === 'sharesIn' ? 1 : -1) * Math.round((t.inv.units || 0) * (t.inv.price || 0));
        else if (!act || act === 'fee') for (const p of parts(t)) { const tag = categoryTax(L.categories.find((c) => c.id === p.category)); if (tag !== 'interest' && tag !== 'dividend' && act !== 'fee') f += toBase(L, p.amount, currencyOf(L, t.account)); }
      }
      if (!f) continue;
      F += f; W += f * ((Date.parse(to) - Date.parse(t.date)) / 86400000) / span;
    }
    const base = V0 + W;
    if (base <= 100000) continue; // under £1,000 invested: too small to measure
    out.push({ year: y, partial: y === yN, from, to, start: V0, end: V1, flows: F, ret: (V1 - V0 - F) / base });
  }
  return out;
}

export const BENCHMARKS = { allshare: 'FTSE All-Share', mix: '60% UK shares, 40% gilts', cash: 'Cash (Treasury bills, then Bank Rate)', world: 'FTSE All-World' };
// An index's return for a calendar year, where it's known: history for UK figures, fetched monthly prices for All-World
export function benchReturn(kind, year, L) {
  const i = year - HIST_FROM;
  if (kind !== 'world' && year >= HIST_FROM && year <= HIST_TO) {
    if (kind === 'allshare') return SHARES[i];
    if (kind === 'mix') return 0.6 * SHARES[i] + 0.4 * GILTS[i];
    if (kind === 'cash') return CASH[i];
  }
  // fetched monthly closes (dividends included) for a tracker of the index
  const m = L.settings?.bench?.[kind]?.months;
  if (!m) return null;
  const end = m[`${year}-12`] ?? (year === new Date().getUTCFullYear() ? Object.entries(m).filter(([k]) => k.startsWith(String(year))).sort().pop()?.[1] : null);
  const start = m[`${year - 1}-12`];
  return start && end ? end / start - 1 : null;
}
export const BENCH_PROXY = { world: 'VWRP.LON', allshare: 'VUKG.LON' };
