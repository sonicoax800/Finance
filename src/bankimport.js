// Bank statement import: CSV and OFX/QFX, duplicate detection and categorisation rules.
import { parseDate, parseMoney, received, findPayee } from './ledger.js';

// ---------- CSV ----------
export function parseCSV(text) {
  const rows = [];
  let row = [], field = '', q = false;
  const t = text.replace(/^\uFEFF/, '');
  const sep = sepGuess(t);
  for (let i = 0; i < t.length; i++) {
    const c = t[i];
    if (q) {
      if (c === '"') { if (t[i + 1] === '"') { field += '"'; i++; } else q = false; }
      else field += c;
    } else if (c === '"') q = true;
    else if (c === sep) { row.push(field); field = ''; }
    else if (c === '\n' || c === '\r') { if (c === '\r' && t[i + 1] === '\n') i++; row.push(field); rows.push(row); row = []; field = ''; }
    else field += c;
  }
  if (field || row.length) { row.push(field); rows.push(row); }
  return rows.filter((r) => r.some((x) => x.trim() !== '')).map((r) => r.map((x) => x.trim()));
}
function sepGuess(t) {
  const first = t.split(/\r?\n/)[0] || '';
  const counts = [[',', (first.match(/,/g) || []).length], [';', (first.match(/;/g) || []).length], ['\t', (first.match(/\t/g) || []).length]];
  counts.sort((a, b) => b[1] - a[1]);
  return counts[0][1] ? counts[0][0] : ',';
}

// ---------- OFX / QFX ----------
export function parseOFX(text) {
  const out = [];
  const tag = (block, name) => {
    const m = block.match(new RegExp(`<${name}>([^<\\r\\n]*)`, 'i'));
    return m ? m[1].trim() : '';
  };
  const blocks = text.split(/<STMTTRN>/i).slice(1).map((b) => b.split(/<\/STMTTRN>/i)[0]);
  for (const b of blocks) {
    const d = tag(b, 'DTPOSTED');
    const date = d ? `${d.slice(0, 4)}-${d.slice(4, 6)}-${d.slice(6, 8)}` : null;
    const amount = parseMoney(tag(b, 'TRNAMT'));
    if (!date || amount === null) continue;
    const name = decode(tag(b, 'NAME') || tag(b, 'PAYEE'));
    const memo = decode(tag(b, 'MEMO'));
    out.push({ date, amount, payee: name || memo, memo: name ? memo : '', fitid: tag(b, 'FITID') || null });
  }
  const currency = tag(text, 'CURDEF');
  const acct = tag(text, 'ACCTID');
  return { rows: out, currency, account: acct };
}
const decode = (s) => s.replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&apos;/g, "'").replace(/&quot;/g, '"');

// CSV rows -> statement lines, given a column mapping {headerRow, date, payee, amount, out, in, memo}
export function csvLines(rows, m) {
  const out = [];
  for (let r = m.headerRow + 1; r < rows.length; r++) {
    const row = rows[r];
    const date = parseDate(row[m.date]);
    let amount = m.amount >= 0 ? parseMoney(row[m.amount]) : null;
    if (m.amount < 0) {
      const o = m.out >= 0 ? parseMoney(row[m.out]) : null, i = m.in >= 0 ? parseMoney(row[m.in]) : null;
      if (o !== null || i !== null) amount = (i || 0) - Math.abs(o || 0);
    }
    if (m.flip && amount !== null) amount = -amount;
    if (!date || !amount) continue;
    out.push({ date, amount, payee: m.payee >= 0 ? row[m.payee] : '', memo: m.memo >= 0 ? row[m.memo] : '', fitid: null });
  }
  return out;
}

// ---------- matching ----------
export const normPayee = (s) => (s || '').toUpperCase().replace(/\b(CARD|PAYMENT|PURCHASE|DD|SO|BGC|FPI|FPO|POS|VIS|DEB|CR|ON|TO|FROM)\b/g, ' ')
  .replace(/\d{2,}/g, ' ').replace(/[^A-Z&' ]/g, ' ').replace(/\s+/g, ' ').trim();

// Existing transactions already covering a statement line (same account, same amount, within 3 days)
export function findDuplicate(L, accountId, line, used) {
  if (line.fitid) {
    const f = L.transactions.find((t) => t.fitid === line.fitid && (t.account === accountId || t.to === accountId));
    if (f) return f;
  }
  const d0 = Date.parse(line.date);
  let best = null, gap = 99;
  for (const t of L.transactions) {
    if (used.has(t.id)) continue;
    const amt = t.account === accountId ? t.amount : t.to === accountId ? received(t) : null;
    if (amt === null || amt !== line.amount) continue;
    const g = Math.abs(Date.parse(t.date) - d0) / 86400000;
    if (g <= 3 && g < gap) { best = t; gap = g; }
  }
  return best;
}

// rule: { id, text, category?, to? (transfer account), rename? }
export function applyRules(L, line) {
  const hay = `${line.payee} ${line.memo}`.toLowerCase();
  const rule = L.rules.find((r) => r.text && hay.includes(r.text.toLowerCase()));
  if (rule) return { rule, category: rule.category || null, to: rule.to || null, payee: rule.rename || line.payee };
  const p = findPayee(L, line.payee) || L.payees.find((x) => normPayee(x.name) && normPayee(x.name) === normPayee(line.payee));
  if (p) return { rule: null, category: p.kind === 'transfer' ? null : p.category, to: p.kind === 'transfer' ? p.to : null, payee: p.name };
  return { rule: null, category: null, to: null, payee: line.payee };
}
