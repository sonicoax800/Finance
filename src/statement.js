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

export function parseStatementText(text, today) {
  const raw = text.replace(/\r/g, '').split('\n').map((l) => l.replace(/[|]/g, ' ').replace(/\s{2,}/g, ' ').trim()).filter(Boolean);
  const rows = [];
  let lastDate = null;
  for (const line of raw) {
    if (/^(date|description|details|transaction|paid out|paid in|money in|money out|balance|opening balance|closing balance|brought forward|carried forward|total)\b/i.test(line) && !(line.match(MONEY) || []).length) continue;
    const ld = leadingDate(line, today);
    let rest = ld ? ld.rest : line;
    if (ld) lastDate = ld.iso;
    const toks = [...rest.matchAll(MONEY)].map((m) => ({ text: m[0], index: m.index }));
    if (!toks.length) {
      // a wrapped description: add it to the line above
      if (!ld && rows.length && rest && rest.length < 60) rows[rows.length - 1].payee += ' ' + rest;
      continue;
    }
    if (!lastDate) continue;
    if (/\b(balance (brought|carried) forward|opening balance|closing balance|start balance|end balance)\b/i.test(rest)) {
      const b = money(toks[toks.length - 1].text);
      rows.push({ date: lastDate, payee: '', amount: null, balance: b ? b.value * (b.sign || 1) : null, marker: true });
      continue;
    }
    const desc = rest.slice(0, toks[0].index).replace(/[~_=|•*»«]+/g, ' ').replace(/[£\s]+$/, '').replace(/\s+/g, ' ').trim();
    const parsed = toks.map((t) => money(t.text)).filter(Boolean);
    const amt = parsed[0];
    const bal = parsed.length > 1 ? parsed[parsed.length - 1] : null;
    rows.push({ date: lastDate, payee: desc || rest.slice(0, 40), amount: amt.value, sign: amt.sign, balance: bal ? bal.value * (bal.sign === -1 ? -1 : 1) : null, raw: line });
  }
  // Work out signs: explicit markers first, then balance changes, then wording.
  const withBal = rows.filter((r) => r.balance !== null);
  let order = 0; // 1 = oldest first, -1 = newest first
  if (withBal.length > 1) order = withBal[0].date <= withBal[withBal.length - 1].date ? 1 : -1;
  const out = [];
  for (let i = 0; i < rows.length; i++) {
    const r = rows[i];
    if (r.marker) continue;
    let sign = r.sign, how = sign ? 'marked' : '';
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
