// Excel import (from your existing workbook) and export (fresh workbook, one tab per account).
// ExcelJS is passed in so this runs in the browser (lazy-loaded) and in tests.

import {
  parseDate, parseMoney, uid, registerFor, balanceOf, accountById, categoryName, ACCOUNT_TYPES, toPounds,
  isTaxFree, taxYearReport, taxYearsWithData, taxYearLabel, fmtDate, toBase, currencyOf, inNetWorth,
} from './ledger.js';
import { valueOf, holdings, hasHoldings } from './invest.js';
import {
  CURRENCIES,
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
  const skipped = [];
  let lastDate = null, carried = 0;
  for (let r = mapping.headerRow + 1; r < rows.length; r++) {
    const row = rows[r] || [];
    const get = (k) => (mapping[k] >= 0 ? row[mapping[k]] : null);
    let date = parseDate(get('date'));
    let amount = null;
    if (mapping.amount >= 0) amount = parseMoney(get('amount'));
    else {
      const o = parseMoney(get('out'));
      const i = parseMoney(get('in'));
      if (o !== null || i !== null) amount = (i || 0) - Math.abs(o || 0);
    }
    if (mapping.flip && amount !== null) amount = -amount;
    const bal = parseMoney(get('balance'));
    const hasAny = row.some((v) => v !== null && v !== undefined && v !== '');
    if (!hasAny) continue;
    // A blank date usually means "same day as the row above"
    if (!date && lastDate && amount) { date = lastDate; carried++; }
    if (date) lastDate = date;
    if (!date || ((amount === null || amount === 0) && bal === null)) {
      skipped.push({ row: r + 1, text: row.map((v) => (v instanceof Date ? parseDate(v) : v)).filter((v) => v !== null && v !== '').join(' | ').slice(0, 90), why: !date ? 'no date' : 'no amount' });
      continue;
    }
    parsed.push({ r, date, amount: amount || 0, payee: str(get('payee')), memo: str(get('memo')), cat: str(get('category')), bal });
  }
  // Sheets kept newest-first are reversed so running balances work.
  if (parsed.length > 1 && parsed[0].date > parsed[parsed.length - 1].date) parsed.reverse();

  // Opening balance and balance check, in the sheet's own row order.
  let opening = meta.opening ?? 0;
  const firstBal = parsed.find((p) => p.bal !== null);
  if (meta.openingFromBalance && firstBal) {
    const before = parsed.slice(0, parsed.indexOf(firstBal) + 1).reduce((s, p) => s + p.amount, 0);
    opening = firstBal.bal - before;
  }
  const mismatches = [];
  const adjustments = [];
  let run = opening;
  for (const p of parsed) {
    run += p.amount;
    if (p.bal !== null && p.bal !== run) {
      mismatches.push({ row: p.r + 1, date: p.date, payee: p.payee, sheet: p.bal, calculated: run });
      if (meta.reconcile) {
        adjustments.push({ date: p.date, amount: p.bal - run, row: p.r + 1 });
        run = p.bal;
      }
    }
  }
  const adjCat = adjustments.length ? categoryLookup('Balance adjustment') : null;
  const ordered = [];
  for (const p of parsed) {
    if (p.amount) ordered.push({ date: p.date, amount: p.amount, payee: p.payee, memo: p.memo, category: p.cat ? categoryLookup(p.cat) : null });
    const adj = adjustments.find((a) => a.row === p.r + 1);
    if (adj) ordered.push({ date: adj.date, amount: adj.amount, payee: 'Balance adjustment', memo: `To match the sheet's balance (row ${adj.row})`, category: adjCat });
  }
  // stable sort by date (keeps same-day order from the sheet)
  ordered.sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0));
  const transactions = ordered.map((t) => ({ id: uid('t'), account: accountId, to: null, cleared: true, ...t }));
  const account = { id: accountId, name: meta.name, type: meta.type || 'current', opening, closed: false };
  let finalBalanceCheck = null;
  const lastBal = [...parsed].reverse().find((p) => p.bal !== null);
  if (lastBal) {
    const calc = opening + transactions.reduce((s, t) => s + t.amount, 0);
    finalBalanceCheck = { sheet: lastBal.bal, calculated: calc };
  }
  return { account, transactions, skipped, carried, mismatches: meta.reconcile ? [] : mismatches, adjusted: adjustments.length, finalBalanceCheck };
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
const SYM = { GBP: '£', EUR: '€', USD: '$' };
const moneyFmt = (cur = 'GBP') => { const s = SYM[cur] || `"${cur} "`; return `${s}#,##0.00;[Red]-${s}#,##0.00`; };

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
    { header: 'Provider', key: 'inst', width: 22 },
    { header: 'Account no.', key: 'num', width: 14 },
    { header: 'Sort code', key: 'sort', width: 11 },
    { header: 'Matures', key: 'mat', width: 12, style: { numFmt: 'dd/mm/yyyy' } },
    { header: 'Currency', key: 'cur', width: 9 },
    { header: `Balance at ${today}`, key: 'native', width: 18, style: { numFmt: '#,##0.00;[Red]-#,##0.00' } },
    { header: 'In £', key: 'bal', width: 16, style: { numFmt: MONEY } },
    { header: '£ incl. future-dated', key: 'all', width: 20, style: { numFmt: MONEY } },
  ];
  head(sum);
  const open = L.accounts.filter((a) => !a.closed);
  const cnt = open.filter(inNetWorth);
  for (const a of cnt) {
    const cur = currencyOf(L, a.id);
    sum.addRow({ name: a.name, type: ACCOUNT_TYPES[a.type] || a.type, inst: a.institution || '', num: a.accountNumber || '', sort: a.sortCode || '', mat: a.maturity ? asDate(a.maturity) : null,
      cur, native: toPounds(valueOf(L, a.id, today)), bal: toPounds(toBase(L, valueOf(L, a.id, today), cur)), all: toPounds(toBase(L, valueOf(L, a.id), cur)) });
  }
  const total = sum.addRow({ name: 'Net worth', bal: { formula: `SUM(I2:I${cnt.length + 1})` }, all: { formula: `SUM(J2:J${cnt.length + 1})` } });
  total.font = { bold: true };

  for (const a of L.accounts) {
    const ws = wb.addWorksheet(safeSheetName(a.name, used));
    ws.columns = [
      { header: 'Date', key: 'date', width: 12, style: { numFmt: 'dd/mm/yyyy' } },
      { header: 'Payee', key: 'payee', width: 30 },
      { header: 'Category / transfer', key: 'cat', width: 26 },
      { header: 'Memo', key: 'memo', width: 24 },
      { header: 'Paid out', key: 'out', width: 13, style: { numFmt: moneyFmt(currencyOf(L, a.id)) } },
      { header: 'Paid in', key: 'in', width: 13, style: { numFmt: moneyFmt(currencyOf(L, a.id)) } },
      { header: 'Balance', key: 'bal', width: 14, style: { numFmt: moneyFmt(currencyOf(L, a.id)) } },
    ];
    head(ws);
    ws.addRow({ payee: 'Opening balance', bal: toPounds(a.opening || 0) });
    for (const r of registerFor(L, a.id)) {
      const t = r.txn;
      const cat = r.other ? (r.amount < 0 ? 'Transfer to ' : 'Transfer from ') + (accountById(L, r.other)?.name || '?')
        : t.splits?.length ? 'Split: ' + t.splits.map((p) => `${categoryName(L, p.category) || 'Uncategorised'} ${toPounds(Math.abs(p.amount)).toFixed(2)}`).join('; ')
        : t.inv ? `${t.inv.action} ${t.inv.units || ''} ${(L.securities || []).find((x) => x.id === t.inv.security)?.name || ''}`.replace(/\s+/g, ' ').trim() : categoryName(L, t.category);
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

  const heldAccts = L.accounts.filter((a) => hasHoldings(L, a.id));
  if (heldAccts.length) {
    const hs = wb.addWorksheet(safeSheetName('Holdings', used));
    hs.columns = [
      { header: 'Account', key: 'acct', width: 22 }, { header: 'Investment', key: 'sec', width: 32 }, { header: 'Ticker / ISIN', key: 'tick', width: 16 },
      { header: 'Units', key: 'units', width: 12, style: { numFmt: '#,##0.####' } }, { header: 'Price', key: 'price', width: 12, style: { numFmt: '#,##0.00##' } },
      { header: 'Price date', key: 'pd', width: 12, style: { numFmt: 'dd/mm/yyyy' } }, { header: 'Value', key: 'val', width: 14, style: { numFmt: MONEY } },
      { header: 'Cost', key: 'cost', width: 14, style: { numFmt: MONEY } }, { header: 'Gain', key: 'gain', width: 14, style: { numFmt: MONEY } },
    ];
    head(hs);
    for (const a of heldAccts) for (const h of holdings(L, a.id, today)) {
      hs.addRow({ acct: a.name, sec: h.sec?.name, tick: h.sec?.ticker || h.sec?.isin || '', units: h.units, price: h.price, pd: h.priceDate ? asDate(h.priceDate) : null, val: toPounds(h.value), cost: toPounds(h.cost), gain: toPounds(h.gain) });
    }
  }
  if ((L.valuations || []).length) {
    const vs = wb.addWorksheet(safeSheetName('Valuations', used));
    vs.columns = [{ header: 'Account', key: 'acct', width: 24 }, { header: 'Date', key: 'date', width: 12, style: { numFmt: 'dd/mm/yyyy' } }, { header: 'Value', key: 'val', width: 16, style: { numFmt: MONEY } }, { header: 'Yearly pension', key: 'pen', width: 16, style: { numFmt: MONEY } }, { header: 'Lump sum', key: 'lump', width: 16, style: { numFmt: MONEY } }, { header: 'Note', key: 'note', width: 30 }];
    head(vs);
    for (const v of [...L.valuations].sort((x, y) => x.date.localeCompare(y.date))) vs.addRow({ acct: L.accounts.find((a) => a.id === v.account)?.name, date: asDate(v.date), val: v.value != null ? toPounds(v.value) : null, pen: v.pension ? toPounds(v.pension) : null, lump: v.lump ? toPounds(v.lump) : null, note: v.note || '' });
  }

  const tax = wb.addWorksheet(safeSheetName('Tax years', used));
  tax.columns = [
    { header: 'Tax year', key: 'y', width: 10 },
    { header: 'Account', key: 'acct', width: 26 },
    { header: 'Tax-free?', key: 'tf', width: 10 },
    { header: 'Interest', key: 'int', width: 13, style: { numFmt: MONEY } },
    { header: 'Dividends', key: 'div', width: 13, style: { numFmt: MONEY } },
  ];
  head(tax);
  for (const y of taxYearsWithData(L, today)) {
    const r = taxYearReport(L, y);
    if (!r.accounts.length && !r.isaSubs) continue;
    for (const a of r.accounts) tax.addRow({ y: taxYearLabel(y), acct: a.account.name, tf: a.taxFree ? 'Yes' : 'No', int: toPounds(a.interest), div: toPounds(a.dividend) });
    const tot = tax.addRow({ y: taxYearLabel(y), acct: 'Total outside ISAs/pensions', int: toPounds(r.interest), div: toPounds(r.dividend) });
    tot.font = { bold: true };
    if (r.isaSubs) tax.addRow({ y: taxYearLabel(y), acct: 'ISA subscriptions', int: toPounds(r.isaSubs) });
    tax.addRow({});
  }
  return wb;
}

// ---------- account details above the table ----------
const DETAIL_LABELS = [
  ['sortCode', /sort\s*code/i],
  ['accountNumber', /(account|a\/c|acc)\s*(no\b|number|num\b|#)|^acc(oun)?t\s*no/i],
  ['maturity', /matur|end\s*date|fixed\s*until|term\s*ends?/i],
  ['rate', /\b(aer|rate|interest rate|gross)\b/i],
  ['institution', /\b(bank|provider|organi[sz]ation|institution|building society|company|platform|lender|held with)\b/i],
  ['reference', /\b(reference|roll number|customer no|member no)\b/i],
];

function asText(v) {
  if (v === null || v === undefined) return '';
  if (v instanceof Date) return v.toISOString().slice(0, 10);
  return String(v).trim();
}

export function detectDetails(rows, headerRow) {
  const out = {};
  const raw = [];
  const top = rows.slice(0, headerRow);
  top.forEach((row, r) => {
    const cells = (row || []).map((v, c) => ({ v, c })).filter((x) => asText(x.v) !== '');
    if (cells.length) raw.push(cells.map((x) => asText(x.v)).join('   '));
    cells.forEach(({ v, c }, i) => {
      if (typeof v !== 'string') return;
      let label = v, value = null;
      const colon = v.indexOf(':');
      if (colon > 0 && v.slice(colon + 1).trim()) { label = v.slice(0, colon); value = v.slice(colon + 1).trim(); }
      label = label.replace(/[:\s-]+$/, '');
      const hit = DETAIL_LABELS.find(([, re]) => re.test(label) && label.length < 40);
      if (!hit) return;
      const key = hit[0];
      if (out[key]) return;
      if (value === null) {
        if (key === 'institution') {
          // "Provider: X" style, or the cell is itself the name ("Nationwide Building Society")
          value = /^(bank|provider|organi[sz]ation|institution|company|platform|lender|held with)$/i.test(label.trim()) ? cells[i + 1]?.v ?? null : v;
        } else value = cells[i + 1]?.v ?? (rows[r + 1] || [])[c] ?? null;
      }
      if (value === null || asText(value) === '') return;
      out[key] = value;
    });
  });
  // Fallbacks by pattern when there were no labels
  const flat = top.flatMap((row) => (row || []).filter((v) => asText(v) !== ''));
  if (!out.sortCode) { const s = flat.map(asText).find((x) => /^\d{2}[-\s]\d{2}[-\s]\d{2}$/.test(x)); if (s) out.sortCode = s; }
  if (!out.accountNumber) {
    const n = flat.map(asText).find((x) => /^\d{6,10}$/.test(x.replace(/\s/g, '')) && !(+x > 20000 && +x < 80000));
    if (n) out.accountNumber = n;
  }
  if (!out.institution) {
    const used = new Set(Object.values(out).map(asText));
    const t = flat.find((v) => typeof v === 'string' && !used.has(v.trim()) && !DETAIL_LABELS.some(([, re]) => re.test(v)) && /[a-z]/i.test(v) && v.length < 60);
    if (t) out.institution = t.trim();
  }
  const d = {
    institution: asText(out.institution),
    accountNumber: asText(out.accountNumber).replace(/\.0$/, ''),
    sortCode: asText(out.sortCode).replace(/\s/g, '-'),
    maturity: out.maturity ? parseDate(out.maturity) || '' : '',
    rate: out.rate !== undefined ? formatRate(out.rate) : '',
    reference: asText(out.reference),
  };
  return { details: d, raw };
}
function formatRate(v) {
  if (typeof v === 'number') return (v < 1 ? +(v * 100).toFixed(3) : v) + '%';
  return asText(v);
}
