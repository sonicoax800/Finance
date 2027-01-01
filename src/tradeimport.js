// Trades, dividends and cash from a platform's transaction history (a CSV file you download), read on the
// device. Platforms lay their files out differently, so columns are found by their headings, with a column
// choice you make once when they aren't. Shares are matched by ticker, ISIN or SEDOL, then by name.
import { parseCSV } from './bankimport.js';
import { parseDate, parseMoney } from './ledger.js';

export const PLATFORMS = [
  ['ajbell', 'AJ Bell', /aj\s*bell|ajbell|youinvest|dodl/i],
  ['hl', 'Hargreaves Lansdown', /hargreaves|lansdown|\bhl\b/i],
  ['vanguard', 'Vanguard', /vanguard/i],
  ['ii', 'interactive investor', /interactive\s*investor|\bii\b/i],
  ['fidelity', 'Fidelity', /fidelity/i],
  ['trading212', 'Trading 212', /trading\s*212/i],
  ['freetrade', 'Freetrade', /freetrade/i],
  ['invest', 'InvestEngine', /investengine/i],
];
export const FIELDS = {
  date: 'Date', type: 'Type', desc: 'Description', name: 'Share or fund', ticker: 'Ticker or code', isin: 'ISIN', sedol: 'SEDOL',
  qty: 'Number of shares', price: 'Price', amount: 'Amount', debit: 'Money out', credit: 'Money in', fees: 'Charges',
};
// heading words for each field, most telling first
const HEAD = {
  date: [/^trade\s*date$/, /^deal\s*date$/, /^(transaction|order|execution|value)\s*date$/, /^date$/, /date/],
  type: [/^(transaction\s*)?type$/, /^action$/, /^activity$/, /type/],
  desc: [/^description$/, /^details$/, /^narrative$/, /^transaction$/, /description|details|reference/],
  name: [/^(stock|security|investment|fund|instrument|holding|asset)(\s*name)?$/, /^name$/, /stock|security|investment|instrument|holding/],
  ticker: [/^(ticker|symbol|epic|tidm)$/, /ticker|symbol|epic|tidm/],
  isin: [/^isin$/, /isin/],
  sedol: [/^sedol$/, /sedol/],
  qty: [/^(quantity|qty|units|shares)$/, /^no\.?\s*of\s*(shares|units)$/, /quantity|units|qty|shares/],
  price: [/^(price|unit\s*price|share\s*price|deal\s*price|unit\s*cost|cost\s*per\s*(unit|share))(\s*\(.*\))?$/, /price/],
  amount: [/^(value|amount|total|net\s*amount|consideration|net\s*value|total\s*value)(\s*\(.*\))?$/, /value|amount|consideration|total/],
  debit: [/^(debit|paid\s*out|money\s*out|withdrawals?)$/, /debit|paid out/],
  credit: [/^(credit|paid\s*in|money\s*in|deposits?)$/, /credit|paid in/],
  fees: [/^(charges?|commission|fees?|dealing\s*(charge|fee))$/, /commission|dealing|charge|fee|stamp/],
};
const norm = (s) => String(s || '').toLowerCase().replace(/[^a-z0-9()% .]/g, ' ').replace(/\s+/g, ' ').trim();

// the heading row: the first with a date heading and at least two other known headings
export function findHeader(rows) {
  for (let i = 0; i < Math.min(rows.length, 15); i++) {
    const h = rows[i].map(norm);
    const hits = Object.values(HEAD).filter((res) => h.some((x) => res.some((re) => re.test(x)))).length;
    if (h.some((x) => /date/.test(x)) && hits >= 3) return i;
  }
  return -1;
}
export function guessColumns(header) {
  const h = header.map(norm), used = new Set(), cols = {};
  for (const f of ['date', 'isin', 'sedol', 'ticker', 'qty', 'price', 'fees', 'debit', 'credit', 'amount', 'type', 'name', 'desc']) {
    for (const re of HEAD[f]) {
      const i = h.findIndex((x, k) => !used.has(k) && re.test(x) && !(f === 'price' && /currency/.test(x)) && !(f === 'amount' && /price|date/.test(x)));
      if (i >= 0) { cols[f] = i; used.add(i); break; }
    }
  }
  return cols;
}
export const platformOf = (fileName, rows) => {
  const hay = `${fileName || ''} ${rows.slice(0, 5).flat().join(' ')}`;
  const p = PLATFORMS.find(([, , re]) => re.test(hay));
  return p ? { key: p[0], name: p[1] } : null;
};
export const signature = (header) => header.map(norm).join('|');

// what a line is, from its type column or its description
const KIND_RES = [
  ['reinvest', /re-?invest/],
  ['buy', /\b(buy|bought|purchase|purch)\b/],
  ['sell', /\b(sell|sold|sale)\b/],
  ['div', /divid|distribution|\bdiv\b/],
  ['interest', /interest/],
  ['cashIn', /tax relief|subscription|deposit|payment in|paid in|transfer in|contribution|lodg|top.?up|receipt|cash in|card payment/],
  ['cashOut', /withdraw|payment out|paid out|transfer out|cash out|payment to/],
  ['fee', /charge|fee|commission|custody|management|admin/],
];
// the type column first; a fund's name (Income Trust, Dividend Growth) only counts when there's no type
export function kindOf(type, desc) {
  const t = String(type || '').toLowerCase();
  if (t) { for (const [k, re] of KIND_RES) if (re.test(t)) return k; if (/\bincome\b/.test(t)) return 'div'; }
  const d = String(desc || '').toLowerCase();
  for (const [k, re] of KIND_RES) if (re.test(d)) return k;
  return null;
}
const num = (s) => { const v = String(s ?? '').replace(/[£$€,\s]/g, '').replace(/^\((.*)\)$/, '-$1'); if (v === '' || v === '-') return null; const p = /p$/i.test(v); const n = parseFloat(v.replace(/p$/i, '')); return Number.isFinite(n) ? (p ? n / 100 : n) : null; };
const money = (s) => { const v = parseMoney(String(s ?? '').replace(/\s/g, '')); return v == null ? null : v; };

// every line of the file, read into one shape
export function readLines(rows, hi, cols) {
  const out = [];
  for (let r = hi + 1; r < rows.length; r++) {
    const x = rows[r], g = (f) => (cols[f] != null ? x[cols[f]] ?? '' : '');
    const date = parseDate(g('date'));
    if (!date) continue;
    const desc = [g('desc'), cols.desc == null ? '' : ''].join('').trim();
    let kind = kindOf(g('type'), desc || g('name'));
    let qty = num(g('qty')), price = num(g('price'));
    // "Bought 120 @ 118.42" in the description, where there's no column for them
    const at = desc.match(/([\d,]+(?:\.\d+)?)\s*(?:units?|shares?)?\s*@\s*£?([\d,]+(?:\.\d+)?)(p)?/i);
    if (at && qty == null) qty = num(at[1]);
    if (at && price == null) price = num(at[2]) / (at[3] ? 100 : 1);
    let amount = cols.amount != null ? money(g('amount')) : null;
    if (amount == null && (cols.debit != null || cols.credit != null)) { const d = money(g('debit')), c = money(g('credit')); amount = c ? Math.abs(c) : d ? -Math.abs(d) : null; }
    const fees = cols.fees != null ? Math.abs(money(g('fees')) || 0) : 0;
    if (qty && amount != null && !g('type') && !['buy', 'sell', 'reinvest'].includes(kind)) kind = amount < 0 ? 'buy' : 'sell';
    if (!kind && qty && amount != null) kind = amount < 0 ? 'buy' : 'sell';
    if (!kind && amount != null && !qty) kind = amount < 0 ? 'cashOut' : 'cashIn';
    if (!kind) continue;
    // the money's direction from what the line is, whatever sign the file uses
    const value = amount != null ? Math.abs(amount) : qty && price ? Math.round(qty * price * 100) + (kind === 'buy' ? fees : kind === 'sell' ? -fees : 0) : null;
    if (value == null) continue;
    // a price in pence: when the number of shares times the price is a hundred times the amount
    if (qty && price && value && Math.abs(qty * price * 100 / value - 100) < 5) price /= 100;
    if (qty && !price && value) price = Math.round((value - (kind === 'buy' ? fees : kind === 'sell' ? -fees : 0)) / qty) / 100;
    out.push({ row: r, date, kind, qty: qty ? Math.abs(qty) : null, price, value, fees, name: (g('name') || desc).trim(), ticker: g('ticker').trim().toUpperCase().replace(/\.(L|LON)$/, ''), isin: g('isin').trim().toUpperCase(), sedol: g('sedol').trim().toUpperCase(), desc });
  }
  return out;
}
// the share a line is about
export function matchSecurity(L, x) {
  const S = L.securities;
  const bare = (t) => String(t || '').toUpperCase().replace(/\.(L|LON)$/, '');
  if (x.isin) { const s = S.find((s) => s.isin && s.isin.toUpperCase() === x.isin); if (s) return s; }
  if (x.sedol) { const s = S.find((s) => s.sedol && s.sedol.toUpperCase() === x.sedol); if (s) return s; }
  if (x.ticker) { const s = S.find((s) => s.ticker && bare(s.ticker) === x.ticker); if (s) return s; }
  // the ISIN or ticker in the description, as some platforms put them there
  const inDesc = (x.desc || '').toUpperCase();
  const s1 = S.find((s) => (s.isin && inDesc.includes(s.isin.toUpperCase())) || (s.sedol && inDesc.includes(s.sedol.toUpperCase())));
  if (s1) return s1;
  const n = norm(x.name);
  if (n) {
    const s = S.find((s) => norm(s.name) === n) || S.find((s) => n.length > 8 && (norm(s.name).startsWith(n.slice(0, 18)) || n.startsWith(norm(s.name).slice(0, 18))));
    if (s) return s;
  }
  return null;
}
const SHARE_KINDS = new Set(['buy', 'sell', 'reinvest']);
const near = (a, b, days = 4) => Math.abs(Date.parse(a) - Date.parse(b)) <= days * 86400000;
// each line checked against the account: new, already in, or to check (no share matched)
export function review(L, account, lines) {
  const have = L.transactions.filter((t) => t.account === account);
  const taken = new Set();
  return lines.map((x) => {
    const sec = SHARE_KINDS.has(x.kind) || x.kind === 'div' ? matchSecurity(L, x) : null;
    const canMake = !!(x.ticker || x.isin || x.sedol || (x.name && x.name.length > 3));
    let status = 'new';
    const dup = have.find((t) => !taken.has(t.id) && near(t.date, x.date) && (
      SHARE_KINDS.has(x.kind) ? t.inv?.action === x.kind && (!sec || t.inv.security === sec.id) && Math.abs((+t.inv.units || 0) - (x.qty || 0)) < 0.001
        : Math.abs(Math.abs(t.amount) - x.value) <= 1 && (x.kind === 'cashIn' || x.kind === 'cashOut' ? !t.inv : (t.inv?.action === x.kind || !t.inv))));
    if (dup) { taken.add(dup.id); status = 'have'; }
    else if ((SHARE_KINDS.has(x.kind) && !sec && !canMake) || (SHARE_KINDS.has(x.kind) && !x.qty)) status = 'check';
    return { ...x, sec, status, newSec: !sec && SHARE_KINDS.has(x.kind) && canMake && !!x.qty };
  });
}
export function readFile(L, text, fileName, account, saved = {}) {
  const rows = parseCSV(text);
  const hi = findHeader(rows);
  const header = hi >= 0 ? rows[hi] : rows[0] || [];
  const sig = signature(header);
  const cols = saved[sig] || (hi >= 0 ? guessColumns(header) : {});
  const ok = cols.date != null && (cols.amount != null || cols.debit != null || cols.credit != null || (cols.qty != null && cols.price != null));
  const lines = ok ? review(L, account, readLines(rows, hi >= 0 ? hi : 0, cols)) : [];
  return { rows, hi: hi >= 0 ? hi : 0, header, sig, cols, ok: ok && lines.length > 0, lines, platform: platformOf(fileName, rows) };
}
// the transactions and new shares to add
export function toOps(L, account, lines, { uid, catFor }) {
  const ops = [], made = new Map();
  for (const x of lines) {
    let sec = x.sec || null;
    if (!sec && x.newSec) {
      const key = x.isin || x.sedol || x.ticker || norm(x.name);
      sec = made.get(key);
      if (!sec) { sec = { id: uid('s'), name: x.name || x.ticker || x.isin, ticker: x.ticker || '', isin: x.isin || '', sedol: x.sedol || undefined, kind: 'fund', pence: false }; made.set(key, sec); ops.push({ type: 'upsertSecurity', security: sec }); }
    }
    const base = { id: uid('t'), account, date: x.date, cleared: true, to: null, memo: x.desc && x.desc !== x.name ? x.desc.slice(0, 120) : '', imported: 'platform' };
    const name = sec?.name || x.name || '';
    if (x.kind === 'buy') ops.push({ type: 'upsertTxn', txn: { ...base, amount: -x.value, payee: name, category: null, inv: { action: 'buy', security: sec?.id, units: x.qty, price: x.price, fees: x.fees || 0 } } });
    else if (x.kind === 'sell') ops.push({ type: 'upsertTxn', txn: { ...base, amount: x.value, payee: name, category: null, inv: { action: 'sell', security: sec?.id, units: x.qty, price: x.price, fees: x.fees || 0 } } });
    else if (x.kind === 'reinvest') ops.push({ type: 'upsertTxn', txn: { ...base, amount: 0, payee: name, category: catFor('Dividends', 'dividend'), inv: { action: 'reinvest', security: sec?.id, units: x.qty, price: x.price, income: x.value } } });
    else if (x.kind === 'div') ops.push({ type: 'upsertTxn', txn: { ...base, amount: x.value, payee: name || 'Dividend', category: catFor('Dividends', 'dividend'), inv: { action: 'div', security: sec?.id } } });
    else if (x.kind === 'interest') ops.push({ type: 'upsertTxn', txn: { ...base, amount: x.value, payee: 'Interest', category: catFor('Interest', 'interest'), inv: { action: 'interest' } } });
    else if (x.kind === 'fee') ops.push({ type: 'upsertTxn', txn: { ...base, amount: -x.value, payee: x.desc || 'Charge', category: catFor('Investment fees', null), inv: { action: 'fee' } } });
    else if (x.kind === 'cashIn') ops.push({ type: 'upsertTxn', txn: { ...base, amount: x.value, payee: x.desc || 'Money in', category: null } });
    else if (x.kind === 'cashOut') ops.push({ type: 'upsertTxn', txn: { ...base, amount: -x.value, payee: x.desc || 'Money out', category: null } });
  }
  return ops;
}
export const TABS = { trades: ['buy', 'sell', 'reinvest'], income: ['div', 'interest'], cash: ['cashIn', 'cashOut', 'fee'] };
export const KIND_NAMES = { buy: 'Bought', sell: 'Sold', reinvest: 'Reinvested', div: 'Dividend', interest: 'Interest', fee: 'Charge', cashIn: 'Money in', cashOut: 'Money out' };
