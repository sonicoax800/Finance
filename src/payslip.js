// Payslips, P60s and P11Ds: read from each page's text on the device, then totalled by tax year.
// Payslips have no standard layout, so you say once which line is which (a "map" from each line's
// label to what it is); P60s and P11Ds follow HMRC's layouts and are read straight away.
import { findDates } from './penstatement.js';
import { annualAllowance } from './invest.js';

export const FIELDS = {
  gross: 'Gross pay', taxable: 'Taxable pay', tax: 'Income tax', ni: 'National Insurance', penEe: 'Pension (you)', penEr: 'Pension (employer)',
  sl: 'Student loan', other: 'Other deduction', net: 'Net pay', ytd: 'Year to date', ignore: 'Ignore',
};
const pad = (n) => String(n).padStart(2, '0');
export const taxYearOfDate = (iso) => (iso.slice(5) >= '04-06' ? +iso.slice(0, 4) : +iso.slice(0, 4) - 1);
export const tyLabel = (y) => `${y}/${String((y + 1) % 100).padStart(2, '0')}`;

// what kind of page: a P60, a P11D, or a payslip
export function pageKind(text) {
  const t = String(text || '');
  if (/\bP60\b/i.test(t) || /end of year certificate/i.test(t)) return 'p60';
  if (/\bP11D\b/i.test(t) || /expenses and benefits/i.test(t) && /cash equivalent/i.test(t)) return 'p11d';
  if (/net pay|take home|payslip|pay advice|gross pay|pay date|payment date/i.test(t)) return 'payslip';
  return null;
}

// amounts on a payslip line: 1,234.56 or 1234.56 (pence always shown), maybe with £ or a minus
const AMT = /(?:£\s?)?(-)?(\d{1,3}(?:,\d{3})+|\d+)\.(\d{2})(-)?(?!\d)/g;
const norm = (s) => s.toLowerCase().replace(/[^a-z0-9 ]+/g, ' ').replace(/\s+/g, ' ').trim();
// a line split into labelled runs: "Basic Salary 7,291.67   PAYE Tax 1,766.42" → two items
export function lineItems(line) {
  const out = [];
  let last = 0, cur = null, m;
  AMT.lastIndex = 0;
  while ((m = AMT.exec(line))) {
    const between = line.slice(last, m.index).replace(/[£:|]/g, ' ').trim();
    const amt = (m[1] || m[4] ? -1 : 1) * (+m[2].replace(/,/g, '') * 100 + +m[3]);
    // words between amounts start a new item; bare spacing continues the current one (more columns)
    if (/[a-z]{2,}/i.test(between) || !cur) { cur = { label: between.replace(/\s+/g, ' '), amounts: [] }; out.push(cur); }
    cur.amounts.push(amt);
    last = m.index + m[0].length;
  }
  return out.filter((x) => x.label && !/^\d/.test(x.label));
}
// every labelled amount on a payslip, each with a key: label, plus which figure on that line
export function payslipItems(text) {
  const items = [];
  const seen = new Map();
  for (const line of String(text || '').split(/\r?\n/)) {
    for (const it of lineItems(line)) {
      const base = norm(it.label); if (!base || base.length > 60) continue;
      it.amounts.forEach((a, i) => {
        let key = `${base}#${i}`;
        const n = seen.get(key) || 0; seen.set(key, n + 1); if (n) key += `~${n}`;
        items.push({ key, label: it.label + (it.amounts.length > 1 ? ` (figure ${i + 1})` : ''), amount: a });
      });
    }
  }
  return items;
}
// a first guess at what each line is, from its label
export function guessField(key) {
  const k = key.split('#')[0], col = +key.split('#')[1].split('~')[0];
  if (/\b(td|ytd|year to date|to date|cumulative|cum)\b/.test(k)) return 'ytd';
  if (col > 0 && /gross|tax|\bni\b|nic|pension|pay|net/.test(k) && !/units|rate|hours/.test(k)) return 'ytd';
  if (/\bnet pay\b|\btake home\b|\bnet payment\b|\bamount paid\b/.test(k)) return 'net';
  if (/\btotal (gross|payments|pay)\b|\bgross pay\b|\btotal earnings\b/.test(k)) return 'gross';
  if (/\btaxable (pay|gross)\b/.test(k)) return 'taxable';
  if (/\b(paye|income tax|tax)\b/.test(k) && !/code|period|taxable|ref/.test(k)) return 'tax';
  if (/\b(ni|nic|national insurance|ee ni|employee ni|nic ee)\b/.test(k) && !/number|no |letter|employer|er ni|ni er/.test(k)) return 'ni';
  if (/\b(employer|er)\b.*\bpension\b|\bpension\b.*\b(employer|er)\b/.test(k)) return 'penEr';
  if (/\bpension|salary sacrifice|\bss\b|\bavc\b/.test(k)) return 'penEe';
  if (/student loan|\bpgl\b|postgrad/.test(k)) return 'sl';
  if (/\b(basic|salary|overtime|bonus|allowance|holiday pay|commission|back pay)\b/.test(k)) return 'gross';
  if (/\b(employer|er) ni\b|\bni (employer|er)\b|\bhours\b|\bunits\b|\brate\b/.test(k)) return 'ignore';
  return null;
}
// guesses for a whole payslip: with a total gross line, the parts of pay above it aren't counted again
export function guessMap(items) {
  const map = {};
  for (const it of items) map[it.key] = guessField(it.key) || 'ignore';
  const total = items.find((it) => map[it.key] === 'gross' && /\b(total|gross pay)\b/.test(it.key.split('#')[0]));
  if (total) for (const it of items) if (map[it.key] === 'gross' && it !== total) map[it.key] = 'ignore';
  return map;
}
// the pay date, tax code and pay period
export function payslipMeta(text) {
  const lines = String(text || '').split(/\r?\n/);
  let date = null;
  for (const l of lines) if (/\b(pay|payment|paid|process(?:ed)?|period end(?:ing)?)\s*(date|on)?\b/i.test(l)) { const d = findDates(l); if (d.length) { date = d[0].iso; break; } }
  if (!date) { const d = findDates(lines.join(' ')); if (d.length) date = d[0].iso; }
  const code = (String(text).match(/\btax code\s*[:\-]?\s*([SCK]?\d{1,4}[LMNTPY]|[SC]?BR|[SC]?D[0-2]|NT|[SC]?0T|K\d{1,4})(?:\s*(?:W1|M1|X|NONCUM))?\b/i) || String(text).match(/\b(\d{3,4}L)\b/))?.[1]?.toUpperCase() || null;
  const sacrifice = /salary sacrifice|\bsal sac\b|\bsmart pension\b|\bss pension\b|pension ss\b/i.test(text);
  return { date, code, sacrifice };
}
// apply your map to a payslip's lines: the figures for the month, and any lines not yet known
export function readPayslip(text, map = {}) {
  const items = payslipItems(text), meta = payslipMeta(text);
  const f = { gross: 0, taxable: null, tax: 0, ni: 0, penEe: 0, penEr: 0, sl: 0, other: 0, net: null };
  const unknown = [];
  for (const it of items) {
    const field = map[it.key];
    if (!field) { if (!/^(\d|date|period|week|month)/.test(it.key)) unknown.push(it); continue; }
    if (field === 'ignore' || field === 'ytd') continue;
    if (field === 'net' || field === 'taxable') f[field] = (f[field] || 0) + it.amount;
    else f[field] += Math.abs(it.amount) * (field === 'gross' ? Math.sign(it.amount) || 1 : 1);
  }
  const deductions = f.tax + f.ni + f.penEe + f.sl + f.other;
  const check = f.net != null && f.gross ? f.gross - deductions - f.net : null;
  return { ...meta, ...f, items, unknown, check, balanced: check != null && Math.abs(check) <= 2 };
}

// P60: pay and tax in this employment, the total for the year, the final tax code, NI
export function readP60(text) {
  const t = String(text || ''), lines = t.split(/\r?\n/);
  const amt = (re, first = false) => { for (const l of lines) if (re.test(l)) { const a = lineItems(l).flatMap((x) => x.amounts); if (a.length) return first ? a[0] : a[a.length - 1]; } return null; };
  let y = null;
  const m = t.match(/tax year (?:to|ending)\s*5(?:th)? april\s*(\d{4})/i) || t.match(/year to 5(?:th)? april\s*(\d{4})/i) || t.match(/\b(\d{4})[-/ ](\d{2,4})\b.*tax year|tax year\D{0,10}(\d{4})\s*(?:-|to|\/)\s*(\d{2,4})/i);
  if (m) y = m[1] && /april/i.test(m[0]) ? +m[1] - 1 : +(m[3] || m[1]);
  const code = (t.match(/final tax code\s*[:\-]?\s*([SCK]?\d{1,4}[LMNTPY]|[SC]?BR|[SC]?D[0-2]|NT|[SC]?0T|K\d{1,4})/i) || [])[1]?.toUpperCase() || null;
  // NI table: the last figure on the letter's row is the employee's contributions
  let ni = null;
  for (const l of lines) { const mm = l.match(/^\s*([A-Z])\s+(?:\d)/); if (mm && /[ABCHJMVZ]/.test(mm[1])) { const a = lineItems('x ' + l.slice(1)).flatMap((x) => x.amounts); if (a.length >= 3) ni = (ni || 0) + a[a.length - 1]; } }
  return {
    ty: y, code,
    pay: amt(/pay in this employment/i), tax: amt(/tax (?:deducted )?in this employment/i),
    payPrev: amt(/pay in previous employment/i), taxPrev: amt(/tax (?:deducted )?in previous employment/i),
    payTotal: amt(/total for year/i, true), ni, sacrifice: null,
  };
}

// P11D: each benefit's cash equivalent, and the tax year
const BENEFITS = [
  ['car', /\bcars?\b(?!.*fuel)|car benefit/i], ['fuel', /car fuel/i], ['medical', /medical|health/i], ['van', /\bvans?\b/i], ['loan', /\bloans?\b/i],
  ['home', /living accommodation/i], ['assets', /\bassets?\b/i], ['vouchers', /vouchers|credit cards/i], ['expenses', /expenses|travel|subsistence/i], ['other', /\bother\b|services supplied|mileage/i],
];
export const BENEFIT_NAMES = { car: 'Car', fuel: 'Car fuel', medical: 'Medical insurance', van: 'Van', loan: 'Loans', home: 'Accommodation', assets: 'Assets', vouchers: 'Vouchers', expenses: 'Expenses', other: 'Other' };
export function readP11D(text) {
  const t = String(text || ''), lines = t.split(/\r?\n/);
  let y = null;
  const m = t.match(/5(?:th)? april\s*(\d{4})/i);
  if (m) y = +m[1] - 1;
  const items = {};
  for (const l of lines) {
    const a = lineItems(l).flatMap((x) => x.amounts).filter((x) => x >= 0); if (!a.length) continue;
    if (/\btotal\b/i.test(l) && !/cash equivalent/i.test(l)) continue;
    const hit = BENEFITS.find(([, re]) => re.test(l));
    if (hit && (/cash equivalent/i.test(l) || a.length === 1)) items[hit[0]] = (items[hit[0]] || 0) + a[a.length - 1];
  }
  return { ty: y, items, total: Object.values(items).reduce((s, v) => s + v, 0) };
}

// pages of one PDF grouped into documents: a payslip may run over two pages with the same pay date
export function groupPages(pages, map = {}) {
  const docs = [];
  pages.forEach((text, i) => {
    const kind = pageKind(text) || (docs.length ? docs[docs.length - 1].kind : 'payslip');
    const prev = docs[docs.length - 1];
    if (kind === 'payslip') {
      const meta = payslipMeta(text);
      if (prev && prev.kind === 'payslip' && (!meta.date || meta.date === prev.date)) { prev.pages.push(i); prev.text += '\n' + text; return; }
      docs.push({ kind, pages: [i], text, date: meta.date });
    } else if (prev && prev.kind === kind && !/\b(P60|P11D)\b/.test(text.slice(0, 200))) { prev.pages.push(i); prev.text += '\n' + text; }
    else docs.push({ kind, pages: [i], text });
  });
  for (const d of docs) {
    if (d.kind === 'payslip') { d.read = readPayslip(d.text, map); d.date = d.read.date; }
    if (d.kind === 'p60') { d.read = readP60(d.text); }
    if (d.kind === 'p11d') { d.read = readP11D(d.text); }
  }
  return docs;
}
export function fileNameFor(d) {
  if (d.kind === 'payslip') return `Payslip ${d.date || 'undated'}.pdf`;
  if (d.kind === 'p60') return `P60 ${d.read?.ty ? tyLabel(d.read.ty).replace('/', '-') : 'undated'}.pdf`;
  return `P11D ${d.read?.ty ? tyLabel(d.read.ty).replace('/', '-') : 'undated'}.pdf`;
}

// ---------- the reports
export function paySettings(L) { const p = L.settings?.pay || {}; return { map: p.map || {}, slips: p.slips || [], p60s: p.p60s || [], p11ds: p.p11ds || [], dbInput: p.dbInput || {}, employer: p.employer || '' }; }
export function byYear(P) {
  const years = new Map();
  const get = (y) => years.get(y) || (years.set(y, { y, label: tyLabel(y), slips: [], gross: 0, taxable: 0, hasTaxable: true, tax: 0, ni: 0, penEe: 0, penEr: 0, sl: 0, net: 0, p60: null, p11d: null }), years.get(y));
  for (const s of P.slips) {
    if (!s.date) continue;
    const r = get(taxYearOfDate(s.date));
    r.slips.push(s);
    for (const k of ['gross', 'tax', 'ni', 'penEe', 'penEr', 'sl', 'net']) r[k] += s[k] || 0;
    if (s.taxable == null) r.hasTaxable = false; else r.taxable += s.taxable;
  }
  for (const p of P.p60s) if (p.ty) get(p.ty).p60 = p;
  for (const p of P.p11ds) if (p.ty) get(p.ty).p11d = p;
  for (const r of years.values()) {
    r.slips.sort((a, b) => a.date.localeCompare(b.date));
    // months with no payslip, for monthly pay, between April (or the first) and March (or the last)
    const months = new Set(r.slips.map((s) => s.date.slice(0, 7)));
    const missing = [];
    if (r.slips.length >= 3) {
      const first = r.p60 ? `${r.y}-04` : r.slips[0].date.slice(0, 7), last = r.p60 ? `${r.y + 1}-03` : r.slips[r.slips.length - 1].date.slice(0, 7);
      for (let [yy, mm] = first.split('-').map(Number); `${yy}-${pad(mm)}` <= last; mm === 12 ? (yy++, mm = 1) : mm++) if (!months.has(`${yy}-${pad(mm)}`)) missing.push(`${yy}-${pad(mm)}`);
    }
    r.missing = missing;
  }
  return [...years.values()].sort((a, b) => b.y - a.y);
}
// each P60 against that year's payslips
export function p60Check(r) {
  if (!r.p60) return null;
  const payslipPay = r.hasTaxable && r.taxable ? r.taxable : r.gross;
  const rows = [
    { what: 'Pay', p60: r.p60.pay, slips: payslipPay },
    { what: 'Income tax', p60: r.p60.tax, slips: r.tax },
    ...(r.p60.ni != null ? [{ what: 'National Insurance', p60: r.p60.ni, slips: r.ni }] : []),
  ];
  for (const x of rows) x.ok = x.p60 == null || Math.abs((x.p60 || 0) - (x.slips || 0)) <= 100;
  const lastCode = r.slips[r.slips.length - 1]?.code || null;
  const codeOk = !r.p60.code || !lastCode || r.p60.code.replace(/^S/, '') === lastCode.replace(/^S/, '');
  const ok = rows.every((x) => x.ok) && codeOk;
  let note = '';
  if (ok) note = `Everything on the P60 matches your ${r.slips.length} payslips.`;
  else if (r.missing.length) note = `Payslips missing for ${r.missing.length} month${r.missing.length === 1 ? '' : 's'}. Add ${r.missing.length === 1 ? 'it' : 'them'}, or accept the P60's figures for the year.`;
  else if (!codeOk) note = 'The tax code changed during the year. A code change can mean tax is put right in later months: check the payslip after the change.';
  else note = 'The figures differ, though no payslip seems missing. A correction may have been made in the next year, or a payslip read wrongly: check the payslip lines.';
  return { rows, ok, code: { p60: r.p60.code, slip: lastCode, ok: codeOk }, note, slips: r.slips.length };
}
// annual allowance: what was paid in each year, and unused allowance carried forward up to 3 years
export function allowance(P, today) {
  const Y = byYear(P), cur = taxYearOfDate(today);
  const years = [];
  for (let y = cur - 6; y <= cur; y++) {
    const r = Y.find((x) => x.y === y);
    const paid = r ? r.penEe + r.penEr : null;
    const db = P.dbInput[y] != null ? +P.dbInput[y] : 0;
    // this year counts as known even before its first payslip; earlier years without payslips aren't carried forward
    const known = paid != null || y === cur;
    years.push({ y, label: tyLabel(y), allowance: annualAllowance(y), paid, db, used: known ? (paid || 0) + db : null, known, none: paid == null });
  }
  for (const r of years) r.unused = r.known ? r.allowance : 0;
  for (let i = 0; i < years.length; i++) {
    const r = years[i]; if (!r.known) continue;
    let need = r.used;
    const own = Math.min(need, r.unused); r.unused -= own; need -= own;
    for (let j = Math.max(0, i - 3); j < i && need > 0; j++) { const u = Math.min(need, years[j].unused); years[j].unused -= u; need -= u; }
    r.excess = need;
  }
  const now = years[years.length - 1], prev = years.slice(-4, -1);
  const carry = prev.reduce((t, r) => t + (r.known ? r.unused : 0), 0);
  return { years: years.slice(-4), now, carry, total: now.unused + carry, unknownYears: prev.filter((r) => !r.known).map((r) => r.label), lapsing: prev[0] };
}
// a tax code's allowance in pence (1257L → £12,570), K codes negative
export function codeAllowance(code) {
  const m = String(code || '').toUpperCase().match(/^[SC]?(K)?(\d{1,4})[LMNTPY]?$/);
  return m ? (m[1] ? -1 : 1) * +m[2] * 1000 : null;
}
