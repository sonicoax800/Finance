// Turn the text of a bank statement (from a screenshot, a scan or pasted text) into lines
// of {date, amount, payee}. Statements vary a lot, so the results are always reviewed.
import { parseMoney } from './ledger.js';

const MONTHS = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];
const MON = '(jan|feb|mar|apr|may|jun|jul|aug|sep|sept|oct|nov|dec)[a-z]*\\.?';
const DATE_RES = [
  { re: new RegExp(`^(?:(?:mon|tue|wed|thu|fri|sat|sun)[a-z]*,?\\s+)?(\\d{1,2})(?:st|nd|rd|th)?[\\s\\-/.]*${MON}(?:[\\s\\-/.,]+(\\d{2,4}))?\\b`, 'i'), f: (m) => [m[1], MONTHS.indexOf(m[2].slice(0, 3).toLowerCase()) + 1, m[3]] },
  { re: new RegExp(`^${MON}\\s+(\\d{1,2})(?:st|nd|rd|th)?(?:,?\\s+(\\d{4}))?\\b`, 'i'), f: (m) => [m[2], MONTHS.indexOf(m[1].slice(0, 3).toLowerCase()) + 1, m[3]] },
  { re: /^(\d{1,2})[/.\-](\d{1,2})[/.\-](\d{2,4})\b/, f: (m) => [m[1], m[2], m[3]] },
  { re: /^(\d{4})-(\d{2})-(\d{2})\b/, f: (m) => [m[3], m[2], m[1]] },
];
// Money with pence: 1,234.56  -12.30  £5.00  12.30CR  (8.00)
const MONEY = /(\(?[-+−]?\s?£?\s?\d{1,3}(?:[,\s]\d{3})*\.\d{2}\)?(?:\s?(?:CR|DR|Cr|Dr|C|D)\b)?)/g;
const CREDIT_WORDS = /\b(salary|wages|refund|interest|dividend|credit|received|deposit|paid in|from|bgc|bank giro|transfer in|cashback|rebate|reversal)\b/i;

function isoDate(d, m, y, today) {
  d = +d; m = +m;
  if (!(m >= 1 && m <= 12 && d >= 1 && d <= 31)) return null;
  let year;
  if (y) { year = +y; if (year < 100) year += 2000; }
  else {
    year = +today.slice(0, 4);
    const guess = `${year}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
    if (guess > today) year -= 1; // no year shown: assume the most recent one
  }
  const dt = new Date(Date.UTC(year, m - 1, d));
  if (dt.getUTCMonth() !== m - 1) return null;
  return dt.toISOString().slice(0, 10);
}

function leadingDate(line, today) {
  for (const { re, f } of DATE_RES) {
    const m = line.match(re);
    if (m) { const [d, mo, y] = f(m); const iso = isoDate(d, mo, y, today); if (iso) return { iso, rest: line.slice(m[0].length).trim() }; }
  }
  return null;
}

function money(tok) {
  let t = tok.replace(/−/g, '-').replace(/\s/g, '');
  let neg = /^\(.*\)$/.test(t) || /^-/.test(t) || /D$|DR$|Dr$/.test(t);
  const pos = /^\+/.test(t) || /C$|CR$|Cr$/.test(t);
  t = t.replace(/[()+\-£]|CR|DR|Cr|Dr|C$|D$/g, '').replace(/,/g, '');
  const v = parseMoney(t);
  if (v === null) return null;
  return { value: v, sign: neg ? -1 : pos ? 1 : 0 };
}

// Bits of a phone screenshot that aren't part of a description: the tab bar, icons read as symbols
const NAV = new Set('home accounts account balances payments payment pay transfers transfer move money insights spending help more menu cards card search settings profile hub products inbox budgets support chat'.split(' '));
const screenJunk = (t) => /[@=©®]/.test(t) || t.replace(/[^a-z]/gi, '').length < t.replace(/\s/g, '').length * 0.6 || t.toLowerCase().split(/\s+/).every((w) => NAV.has(w));

// A page break in text read from a PDF
export const PAGE_BREAK = '[[page]]';
// Column headings over a statement's transaction table, such as "Date  Date  Transaction Details  Amount"
const TABLE_HEAD = /\b(date|posted)\b.*\b(transaction details|details|description)\b|\b(transaction details|description)\b.*\b(amount|paid out|money out|debit)\b/i;
// Labels some card statements print under a description
const TAGS = /^(goods|services|goods and services|contactless|online|in store)$/i;

export function parseStatementText(text, today) {
  const raw = text.replace(/\r/g, '').split('\n').map((l) => l.replace(/[|]/g, ' ').replace(/\s{2,}/g, ' ').trim()).filter(Boolean);
  // If the text has a table with column headings (as in PDF statements), only lines inside a table
  // count, which leaves out summaries, interest rates and the small print. A table ends at its total.
  const tables = raw.some((l) => TABLE_HEAD.test(l) && !(l.match(MONEY) || []).length);
  let inTable = !tables, canWrap = true;
  const rows = [];
  let lastDate = null;
  for (const line of raw) {
    if (line === PAGE_BREAK) { canWrap = false; continue; }
    if (tables && TABLE_HEAD.test(line) && !(line.match(MONEY) || []).length) { inTable = true; canWrap = false; continue; }
    if (tables && /^total\b/i.test(line)) { inTable = false; continue; }
    if (!inTable) continue;
    if (/^(date|description|details|transaction|paid out|paid in|money in|money out|balance|opening balance|closing balance|brought forward|carried forward|total|amount|foreign spend)\b/i.test(line) && !(line.match(MONEY) || []).length) continue;
    // "CR" printed under an amount marks it as money in
    if (/^(CR|DR)$/i.test(line)) { const r = rows[rows.length - 1]; if (r && r.amount !== null && !r.sign) r.sign = /cr/i.test(line) ? 1 : -1; continue; }
    if (TAGS.test(line)) continue;
    const ld = leadingDate(line, today);
    let rest = ld ? ld.rest : line;
    if (ld) {
      lastDate = ld.iso;
      // a second date straight after the first is the date the bank processed it
      const ld2 = leadingDate(rest, today);
      if (ld2 && /[a-z]/i.test(ld2.rest)) rest = ld2.rest;
    }
    const toks = [...rest.matchAll(MONEY)].map((m) => ({ text: m[0], index: m.index }));
    const last = rows[rows.length - 1];
    if (!toks.length) {
      if (ld && rest && lastDate) { rows.push({ date: lastDate, payee: rest.replace(/[~_=|•*»«]+/g, ' ').replace(/\s+/g, ' ').trim(), amount: null, sign: 0, balance: null, raw: line, pending: true }); canWrap = true; continue; }
      // a wrapped description: add it to the line above
      if (!ld && canWrap && last && rest && rest.length < 60 && !screenJunk(rest)) last.payee += ' ' + rest;
      continue;
    }
    // an amount printed a little below its description, as PDFs sometimes come out
    if (!ld && last?.pending && !rest.replace(MONEY, '').replace(/[£\s]+/g, '')) {
      const b = money(toks[0].text);
      if (b) { last.amount = b.value; last.sign = b.sign; last.pending = false; last.raw += ' ' + rest; }
      continue;
    }
    if (!lastDate) continue;
    if (/\b(balance (brought|carried) forward|opening balance|closing balance|start balance|end balance)\b/i.test(rest)) {
      const b = money(toks[toks.length - 1].text);
      rows.push({ date: lastDate, payee: '', amount: null, balance: b ? b.value * (b.sign || 1) : null, marker: true });
      continue;
    }
    // A date with nothing but an amount beside it, as in app screenshots that show the day's
    // closing balance in each date heading. Checked against the sums further down.
    if (ld && toks.length === 1 && !rest.replace(MONEY, '').replace(/[~_=|•*»«@\s]+/g, '')) {
      const b = money(toks[0].text);
      if (b) { rows.push({ date: lastDate, payee: rest.slice(0, 40), amount: b.value, sign: b.sign, balance: null, raw: line, header: b.value * (b.sign === -1 ? -1 : 1) }); continue; }
    }
    const desc = rest.slice(0, toks[0].index).replace(/[~_=|•*»«]+/g, ' ').replace(/[£\s]+$/, '').replace(/\s+/g, ' ').trim();
    const parsed = toks.map((t) => money(t.text)).filter(Boolean);
    const amt = parsed[0];
    const bal = parsed.length > 1 ? parsed[parsed.length - 1] : null;
    rows.push({ date: lastDate, payee: desc || rest.slice(0, 40), amount: amt.value, sign: amt.sign, balance: bal ? bal.value * (bal.sign === -1 ? -1 : 1) : null, raw: line });
    canWrap = true;
  }
  for (let i = rows.length - 1; i >= 0; i--) if (rows[i].pending) rows.splice(i, 1);
  dayBalances(rows);
  // Work out signs: explicit markers first, then balance changes, then wording.
  const withBal = rows.filter((r) => r.balance !== null);
  let order = 0; // 1 = oldest first, -1 = newest first
  if (withBal.length > 1) order = withBal[0].date <= withBal[withBal.length - 1].date ? 1 : -1;
  const out = [];
  for (let i = 0; i < rows.length; i++) {
    const r = rows[i];
    if (r.marker) continue;
    let sign = r.sign, how = r.signHow || (sign ? 'marked' : '');
    if (!sign && r.balance !== null) {
      // find the neighbouring balance in time order
      const prevIdx = order === -1 ? i + 1 : i - 1;
      const p = rows[prevIdx];
      if (p && p.balance !== null) {
        const diff = r.balance - p.balance;
        if (Math.abs(Math.abs(diff) - r.amount) <= 1) { sign = diff >= 0 ? 1 : -1; how = 'balance'; }
      }
    }
    if (!sign) { sign = CREDIT_WORDS.test(r.payee) ? 1 : -1; how = 'guess'; }
    out.push({ date: r.date, payee: r.payee.replace(/\s+/g, ' ').trim(), memo: '', amount: sign * r.amount, fitid: null, how, raw: r.raw });
  }
  return out;
}

// The summary on the front of a credit card statement: balances, minimum payment, due date.
// Returns null when the text doesn't look like one.
const LONG_DATE = new RegExp(`(\\d{1,2})(?:st|nd|rd|th)?\\s+${MON}\\s+(\\d{4})|(\\d{1,2})/(\\d{1,2})/(\\d{2,4})`, 'i');
const dateIn = (t) => { const m = t.match(LONG_DATE); if (!m) return null; return m[1] ? isoDate(m[1], MONTHS.indexOf(m[2].slice(0, 3).toLowerCase()) + 1, m[3], '9999-12-31') : isoDate(m[4], m[5], m[6], '9999-12-31'); };
const amountIn = (t) => { const m = t.match(MONEY) || t.match(/£\s?\d{1,3}(?:,\d{3})*\.\d{2}/); if (!m) return null; const b = money(m[0]); return b ? b.value : null; };
export function parseCardSummary(text) {
  const lines = text.replace(/\r/g, '').split('\n').map((l) => l.replace(/\s+/g, ' ').trim()).filter(Boolean).slice(0, 200);
  const out = {};
  const after = (re, get, span = 2) => {
    for (let i = 0; i < lines.length; i++) {
      const m = lines[i].match(re); if (!m) continue;
      const v = get(lines[i].slice(m.index + m[0].length)); if (v !== null) return v;
      for (let j = 1; j <= span && i + j < lines.length; j++) { const w = get(lines[i + j]); if (w !== null) return w; }
    }
    return null;
  };
  const eq = text.replace(/\s+/g, ' ').match(/£?\s?(\d[\d,]*\.\d{2})\s*-\s*£?\s?(\d[\d,]*\.\d{2})\s*\+\s*£?\s?(\d[\d,]*\.\d{2})\s*=\s*£?\s?(\d[\d,]*\.\d{2})/);
  if (eq) [out.previous, out.credits, out.debits, out.closing] = eq.slice(1, 5).map((v) => parseMoney(v.replace(/,/g, '')));
  if (out.closing == null) out.closing = after(/\b(closing|new|statement) balance\b/i, amountIn);
  out.minimum = after(/\bminimum (re)?payment\b/i, amountIn);
  out.due = after(/\bpayment due( date)?\b|\bdue date\b/i, dateIn);
  const per = text.replace(/\s+/g, ' ').match(new RegExp(`statement period\\s+from\\s+(\\d{1,2})\\s+${MON}(?:\\s+(\\d{4}))?\\s+to\\s+(\\d{1,2})\\s+${MON}\\s+(\\d{4})`, 'i'));
  if (per) { out.to = isoDate(per[4], MONTHS.indexOf(per[5].slice(0, 3).toLowerCase()) + 1, per[6], '9999-12-31'); out.from = isoDate(per[1], MONTHS.indexOf(per[2].slice(0, 3).toLowerCase()) + 1, per[3] || (+per[6] - (per[5].slice(0, 3).toLowerCase() === 'jan' && per[2].slice(0, 3).toLowerCase() === 'dec' ? 1 : 0)), '9999-12-31'); }
  if (out.closing == null || !out.due) return null;
  return out;
}

// Signs for the amounts in a group that add up to target (pence), or null if no single answer
function solveSigns(group, target) {
  const unknown = group.filter((r) => !r.sign);
  if (unknown.length > 10) return null;
  const known = group.reduce((t, r) => t + (r.sign ? r.sign * r.amount : 0), 0);
  let found = null;
  for (let m = 0; m < 1 << unknown.length; m++) {
    const sum = unknown.reduce((t, r, i) => t + (m >> i & 1 ? r.amount : -r.amount), known);
    if (Math.abs(sum - target) <= 1) { if (found !== null) return null; found = m; }
  }
  return found === null ? null : unknown.map((r, i) => [r, found >> i & 1 ? 1 : -1]);
}

// Date headings showing only an amount are running balances when the maths agree: the change
// between two headings equals the day's entries. Then they're dropped (and settle any unknown
// signs); otherwise they stay as ordinary lines to review.
function dayBalances(rows) {
  const heads = rows.map((r, i) => (r.header !== undefined ? i : -1)).filter((i) => i >= 0);
  if (heads.length < 2) return;
  const groupAt = (k) => rows.slice(heads[k] + 1, k + 1 < heads.length ? heads[k + 1] : rows.length).filter((r) => !r.marker && r.header === undefined);
  let ok = 0, bad = 0;
  const fixes = [];
  for (let k = 0; k + 1 < heads.length; k++) {
    const a = rows[heads[k]].header, b = rows[heads[k + 1]].header;
    const newestFirst = solveSigns(groupAt(k), a - b); // heading shows the balance after its own day
    const oldestFirst = newestFirst ? null : solveSigns(groupAt(k + 1), b - a);
    const s = newestFirst || oldestFirst;
    if (s) { ok++; fixes.push(...s); } else bad++;
  }
  if (!ok || bad > ok) return;
  for (const [r, sign] of fixes) { r.sign = sign; r.signHow = 'balance'; }
  for (const i of heads) rows[i].marker = true;
}

// ---------- receipts ----------
// From the text of a photographed receipt: the shop (first line with letters), the date and the
// total (the amount on a TOTAL / BALANCE / AMOUNT DUE line, else the largest amount).
export function parseReceipt(text, today) {
  const lines = String(text || '').split(/\r?\n/).map((x) => x.replace(/\s+/g, ' ').trim()).filter(Boolean);
  const money = (s) => [...s.matchAll(/(?:£|€|\$)?\s?(\d{1,5}(?:,\d{3})*[.,]\d{2})(?!\d)/g)].map((m) => Math.round(parseFloat(m[1].replace(/,(?=\d{3})/g, '').replace(',', '.')) * 100));
  let total = null;
  for (const l of lines) {
    if (/sub ?total|vat|change|cash back|savings|discount|tax\b/i.test(l)) continue;
    if (/\b(total|balance( due)?|amount( due)?|to pay|card|visa|mastercard|contactless|importe|total a pagar)\b/i.test(l)) {
      const m = money(l); if (m.length) { const v = Math.max(...m); if (total === null || /total/i.test(l)) total = v; }
    }
  }
  if (total === null) { const all = lines.flatMap(money); if (all.length) total = Math.max(...all); }
  let date = null;
  for (const l of lines) {
    const m = l.match(/\b(\d{1,2})[/.-](\d{1,2})[/.-](\d{2,4})\b/);
    if (m) {
      let [, d, mo, y] = m; y = y.length === 2 ? '20' + y : y;
      const iso = `${y}-${String(mo).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
      if (!isNaN(Date.parse(iso)) && iso <= today && +mo <= 12) { date = iso; break; }
    }
  }
  const shop = (lines.find((l) => /[a-z]{3,}/i.test(l) && !/receipt|welcome|thank|tel|vat no|www|http/i.test(l)) || '').replace(/[^\p{L}\p{N} &'’.-]/gu, '').trim().slice(0, 40);
  return { shop: shop ? shop.replace(/\b([A-Z])([A-Z]+)\b/g, (w, a, b) => a + b.toLowerCase()) : '', total, date };
}
