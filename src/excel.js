// Excel import (from your existing workbook) and export (fresh workbook, one tab per account).
// ExcelJS is passed in so this runs in the browser (lazy-loaded) and in tests.

import {
  parseDate, parseMoney, uid, registerFor, balanceOf, accountById, categoryName, ACCOUNT_TYPES, toPounds,
} from './ledger.js';

export function cellValue(v) {
  if (v === null || v === undefined) return null;
  if (v instanceof Date) return v;
  if (typeof v === 'object') {
    if ('result' in v) return cellValue(v.result);
    if ('richText' in v) return v.richText.map((r) => r.text).join('');
    if ('text' in v) return v.text;
    if ('error' in v) return null;
    return null;
  }
  return v;
}

export async function readWorkbook(ExcelJS, arrayBuffer) {
  const wb = new ExcelJS.Workbook();
  await wb.xlsx.load(arrayBuffer);
  const sheets = [];
  wb.eachSheet((ws) => {
    const rows = [];
    ws.eachRow({ includeEmpty: true }, (row, n) => {
      const vals = [];
      row.eachCell({ includeEmpty: true }, (cell, c) => { vals[c - 1] = cellValue(cell.value); });
      rows[n - 1] = vals;
    });
    for (let i = 0; i < rows.length; i++) if (!rows[i]) rows[i] = [];
    sheets.push({ name: ws.name, rows });
  });
  return sheets;
}

const KEYS = {
  date: /\bdate\b/i,
  payee: /payee|description|details|narrative|\bdesc\b|merchant|transaction|^name$|^item$/i,
  amount: /^(amount|value|amt)\b/i,
  out: /paid out|money out|debit|withdraw|payment|spent|^out$|outgoing/i,
  in: /paid in|money in|credit|deposit|receipt|^in$|income|incoming/i,
  balance: /balance/i,
  category: /categor/i,
  memo: /memo|note|reference|\bref\b|comment/i,
};

export function guessMapping(rows) {
  let best = { headerRow: 0, score: -1, cols: {} };
  for (let r = 0; r < Math.min(rows.length, 20); r++) {
    const row = rows[r] || [];
    const cols = {};
    let score = 0;
    row.forEach((v, c) => {
      if (typeof v !== 'string') return;
      const s = v.trim();
      for (const [k, re] of Object.entries(KEYS)) {
        if (cols[k] === undefined && re.test(s)) {
          // "credit card" etc. shouldn't count as both payee and in
          if (k === 'in' && cols.out === c) continue;
          cols[k] = c; score++; break;
        }
      }
    });
    if (score > best.score) best = { headerRow: r, score, cols };
  }
  const m = { headerRow: best.headerRow, ...Object.fromEntries(Object.keys(KEYS).map((k) => [k, best.cols[k] ?? -1])) };
  if (m.amount >= 0 && (m.out >= 0 || m.in >= 0)) { m.out = -1; m.in = -1; }
  return m;
}

export function headerLabels(rows, headerRow) {
  const row = rows[headerRow] || [];
  const width = Math.max(...rows.slice(0, 50).map((r) => r.length), row.length);
  return Array.from({ length: width }, (_, i) => {
    const h = row[i];
    const letter = colLetter(i);
    return h !== null && h !== undefined && h !== '' ? `${letter}: ${String(h).slice(0, 30)}` : `Column ${letter}`;
  });
}
function colLetter(i) { let s = ''; i++; while (i) { const m = (i - 1) % 26; s = String.fromCharCode(65 + m) + s; i = Math.floor((i - 1) / 26); } return s; }

// mapping: {headerRow, date, payee, amount, out, in, balance, category, memo, outIsPositive}
export function buildAccountImport(rows, mapping, meta, categoryLookup) {
  const accountId = meta.id || uid('a');
  const parsed = [];
  let skipped = 0;
  for (let r = mapping.headerRow + 1; r < rows.length; r++) {
    const row = rows[r] || [];
    const get = (k) => (mapping[k] >= 0 ? row[mapping[k]] : null);
    const date = parseDate(get('date'));
    let amount = null;
    if (mapping.amount >= 0) amount = parseMoney(get('amount'));
    else {
      const o = parseMoney(get('out'));
      const i = parseMoney(get('in'));
      if (o !== null || i !== null) amount = (i || 0) - Math.abs(o || 0);
    }
    if (mapping.flip && amount !== null) amount = -amount;
    const hasAny = row.some((v) => v !== null && v !== undefined && v !== '');
    if (!date || amount === null || amount === 0) { if (hasAny) skipped++; continue; }
    parsed.push({ r, date, amount, payee: str(get('payee')), memo: str(get('memo')), cat: str(get('category')), bal: parseMoney(get('balance')) });
  }
  // Sheets kept newest-first get reversed so running balances work.
  if (parsed.length > 1 && parsed[0].date > parsed[parsed.length - 1].date) parsed.reverse();
  // stable sort by date
  parsed.sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0));

  let opening = meta.opening ?? 0;
  if (meta.openingFromBalance && parsed.length && parsed[0].bal !== null) opening = parsed[0].bal - parsed[0].amount;

  const transactions = parsed.map((p) => ({
    id: uid('t'), date: p.date, account: accountId, amount: p.amount, payee: p.payee, memo: p.memo,
    category: p.cat ? categoryLookup(p.cat) : null, to: null, cleared: true,
  }));
  const account = { id: accountId, name: meta.name, type: meta.type || 'current', opening, closed: false };
  let finalBalanceCheck = null;
  const lastBal = [...parsed].reverse().find((p) => p.bal !== null);
  if (lastBal) {
    const calc = opening + parsed.reduce((s, p) => s + p.amount, 0);
    finalBalanceCheck = { sheet: lastBal.bal, calculated: calc };
  }
  return { account, transactions, skipped, finalBalanceCheck };
}
function str(v) {
  if (v === null || v === undefined) return '';
  if (v instanceof Date) return '';
  return String(v).trim();
}

// ---------- export ----------
function safeSheetName(name, used) {
  let base = String(name).replace(/[\[\]:*?\/\\]/g, ' ').trim().slice(0, 31) || 'Sheet';
  let n = base, i = 2;
  while (used.has(n.toLowerCase())) { const suf = ` (${i++})`; n = base.slice(0, 31 - suf.length) + suf; }
  used.add(n.toLowerCase());
  return n;
}

const MONEY = '£#,##0.00;[Red]-£#,##0.00';

export function buildExport(ExcelJS, L, today) {
  const wb = new ExcelJS.Workbook();
  wb.creator = 'Finance app';
  wb.created = new Date();
  const used = new Set();
  const asDate = (iso) => { const [y, m, d] = iso.split('-').map(Number); return new Date(Date.UTC(y, m - 1, d)); };
  const head = (ws) => { ws.getRow(1).font = { bold: true }; ws.views = [{ state: 'frozen', ySplit: 1 }]; };

  const sum = wb.addWorksheet(safeSheetName('Summary', used));
  sum.columns = [
    { header: 'Account', key: 'name', width: 28 },
    { header: 'Type', key: 'type', width: 16 },
    { header: `Balance at ${today}`, key: 'bal', width: 18, style: { numFmt: MONEY } },
    { header: 'Balance incl. future-dated', key: 'all', width: 24, style: { numFmt: MONEY } },
  ];
  head(sum);
  const open = L.accounts.filter((a) => !a.closed);
  for (const a of open) sum.addRow({ name: a.name, type: ACCOUNT_TYPES[a.type] || a.type, bal: toPounds(balanceOf(L, a.id, today)), all: toPounds(balanceOf(L, a.id)) });
  const total = sum.addRow({ name: 'Net worth', bal: { formula: `SUM(C2:C${open.length + 1})` }, all: { formula: `SUM(D2:D${open.length + 1})` } });
  total.font = { bold: true };

  for (const a of L.accounts) {
    const ws = wb.addWorksheet(safeSheetName(a.name, used));
    ws.columns = [
      { header: 'Date', key: 'date', width: 12, style: { numFmt: 'dd/mm/yyyy' } },
      { header: 'Payee', key: 'payee', width: 30 },
      { header: 'Category / transfer', key: 'cat', width: 26 },
      { header: 'Memo', key: 'memo', width: 24 },
      { header: 'Paid out', key: 'out', width: 13, style: { numFmt: MONEY } },
      { header: 'Paid in', key: 'in', width: 13, style: { numFmt: MONEY } },
      { header: 'Balance', key: 'bal', width: 14, style: { numFmt: MONEY } },
    ];
    head(ws);
    ws.addRow({ payee: 'Opening balance', bal: toPounds(a.opening || 0) });
    for (const r of registerFor(L, a.id)) {
      const t = r.txn;
      const cat = r.other ? (r.amount < 0 ? 'Transfer to ' : 'Transfer from ') + (accountById(L, r.other)?.name || '?') : categoryName(L, t.category);
      ws.addRow({
        date: asDate(t.date), payee: t.payee, cat, memo: t.memo,
        out: r.amount < 0 ? toPounds(-r.amount) : null, in: r.amount > 0 ? toPounds(r.amount) : null, bal: toPounds(r.balance),
      });
    }
  }

  const all = wb.addWorksheet(safeSheetName('All transactions', used));
  all.columns = [
    { header: 'Date', key: 'date', width: 12, style: { numFmt: 'dd/mm/yyyy' } },
    { header: 'Account', key: 'acct', width: 22 },
    { header: 'Payee', key: 'payee', width: 30 },
    { header: 'Category', key: 'cat', width: 22 },
    { header: 'Transfer to', key: 'to', width: 22 },
    { header: 'Memo', key: 'memo', width: 24 },
    { header: 'Amount', key: 'amt', width: 13, style: { numFmt: MONEY } },
  ];
  head(all);
  const txns = [...L.transactions].sort((a, b) => (a.date + String(a.seq).padStart(9, '0')).localeCompare(b.date + String(b.seq).padStart(9, '0')));
  for (const t of txns) {
    all.addRow({
      date: asDate(t.date), acct: accountById(L, t.account)?.name, payee: t.payee, cat: categoryName(L, t.category),
      to: t.to ? accountById(L, t.to)?.name : '', memo: t.memo, amt: toPounds(t.amount),
    });
  }
  all.autoFilter = { from: 'A1', to: 'G1' };
  return wb;
}
