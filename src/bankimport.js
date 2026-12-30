import { firstRule } from './rules.js';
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
// ---------- guessing a category from similar transactions already entered ----------
// Bank descriptions vary ("COMPRA EN MERCADONA VALENCIA, CON LA TARJETA ..." one month,
// "MERCADONA 2213" the next), so compare the distinctive words rather than the whole text.
const STOP = new Set(('card payment purchase debit credit dd so bgc fpi fpo pos vis deb cr on to from the and of ltd limited plc uk gb com www co net org '
  + 'contactless visa mastercard maestro amex ref reference online transfer direct standing order bill bank faster apple pay google paypal '
  + 'compra en con la el los las de del tarjeta pago recibo transferencia cargo abono adeudo sl sa slu por num nº fecha operacion op devolucion comercio terminal '
  + 'achat paiement carte prelevement virement chez kauf karte zahlung lastschrift').split(' '));
export function payeeWords(s) {
  return [...new Set(String(s || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '')
    .split(/[^a-z0-9&]+/).filter((w) => w.length >= 2 && !/\d/.test(w) && !STOP.has(w)))];
}
// Build once per import: each distinct set of words with the category (or transfer) it was given
export function similarIndex(L, extra = []) {
  const byKey = new Map();
  for (const t of [...L.transactions, ...extra]) {
    if (t.inv || t.splits?.length || (!t.category && !t.to)) continue;
    const words = payeeWords(t.payee);
    if (!words.length) continue;
    const key = words.join(' ');
    const e = byKey.get(key) || { words: new Set(words), payee: t.payee, votes: new Map() };
    const v = t.to ? 'to:' + (t.account) + '>' + t.to : 'cat:' + t.category;
    e.votes.set(v, (e.votes.get(v) || 0) + 1);
    byKey.set(key, e);
  }
  const byWord = new Map();
  for (const e of byKey.values()) for (const w of e.words) (byWord.get(w) || byWord.set(w, []).get(w)).push(e);
  return { byWord };
}
// Best match for a description: most of the shorter description's words must appear in the
// other, and a single shared word only counts if it is the first distinctive word of both.
export function guessSimilar(index, text, account) {
  const words = payeeWords(text);
  if (!words.length || !index) return null;
  const seen = new Set();
  let best = null;
  for (const w of words) for (const e of index.byWord.get(w) || []) {
    if (seen.has(e)) continue; seen.add(e);
    const shared = words.filter((x) => e.words.has(x)).length;
    const first = [...e.words][0] === words[0];
    // the first distinctive word is usually the business; later words are often the town
    const score = Math.max(shared / Math.min(words.length, e.words.size), first && words[0].length >= 4 ? 0.75 : 0);
    if (shared < 2 && !(first && words[0].length >= 4)) continue;
    if (score < 0.66) continue;
    const total = [...e.votes.values()].reduce((a, b) => a + b, 0);
    const rank = score * 10 + (first ? 1 : 0) + Math.min(total, 20) / 100;
    if (!best || rank > best.rank) best = { e, rank, score };
  }
  if (!best) return null;
  // the most used outcome for that payee; a transfer only counts from the same account
  const votes = [...best.e.votes].filter(([v]) => !v.startsWith('to:') || v.startsWith('to:' + account + '>')).sort((a, b) => b[1] - a[1]);
  if (!votes.length) return null;
  const [v] = votes[0];
  return v.startsWith('cat:') ? { category: v.slice(4), to: null, like: best.e.payee } : { category: null, to: v.split('>')[1], like: best.e.payee };
}
// For imports without a review screen: fill in categories on uncategorised lines
export function fillSimilar(L, txns) {
  const idx = similarIndex(L, txns);
  let n = 0;
  for (const t of txns) {
    if (t.category || t.to || t.inv || t.splits?.length || !t.payee) continue;
    const g = guessSimilar(idx, t.payee, t.account);
    if (g?.category) { t.category = g.category; n++; }
  }
  return n;
}

export function applyRules(L, line, index) {
  const rule = firstRule(L, line);
  if (rule) {
    // a rule that only flags or adds a note still lets the payee memory pick the category
    if (!rule.category && !rule.to) { const r = applyRules({ ...L, rules: [] }, line, index); return { ...r, rule, payee: rule.rename || r.payee, look: !!rule.look, note: rule.note || null }; }
    return { rule, category: rule.category || null, to: rule.to || null, payee: rule.rename || line.payee, look: !!rule.look, note: rule.note || null };
  }
  const p = findPayee(L, line.payee) || L.payees.find((x) => normPayee(x.name) && normPayee(x.name) === normPayee(line.payee));
  if (p && (p.category || p.to)) return { rule: null, category: p.kind === 'transfer' ? null : p.category, to: p.kind === 'transfer' ? p.to : null, payee: p.name };
  const g = index && guessSimilar(index, `${line.payee} ${line.memo || ''}`, line.account);
  if (g) return { rule: null, category: g.category, to: g.to, payee: p?.name || line.payee, guessed: true, like: g.like };
  return { rule: null, category: null, to: null, payee: p?.name || line.payee };
}

// A credit card's lines the wrong way round? Spending should be money out (negative) and payments to
// the card money in. Card exports often print spending as positive: if the payments are negative,
// or with no payments nearly everything is positive, they need turning round.
const CARD_PAYMENT = /\b(payment|thank you|paid|direct debit|dd received|received)\b/i;
export function cardSignsBackwards(lines) {
  const ls = lines.filter((x) => x.amount);
  if (ls.length < 2) return false;
  const pay = ls.filter((x) => CARD_PAYMENT.test(`${x.payee || ''} ${x.memo || ''} ${x.raw || ''}`) && !/refund/i.test(`${x.payee || ''} ${x.raw || ''}`));
  if (pay.length) { const neg = pay.filter((x) => x.amount < 0).length; if (neg > pay.length / 2) return true; if (neg < pay.length / 2) return false; }
  const pos = ls.filter((x) => x.amount > 0).length;
  return pos / ls.length >= 0.8;
}
