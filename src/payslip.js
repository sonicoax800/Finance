// Payslips, P45s, P60s and P11Ds: a PDF's pages sorted into documents, each named by its pay date or
// tax year, so a big PDF can be split into one PDF for each. Read on the device; nothing is analysed.
import { findDates } from './penstatement.js';

export const taxYearOfDate = (iso) => (iso.slice(5) >= '04-06' ? +iso.slice(0, 4) : +iso.slice(0, 4) - 1);
export const tyLabel = (y) => `${y}/${String((y + 1) % 100).padStart(2, '0')}`;
export const KINDS = { payslip: 'Payslip', p45: 'P45', p60: 'P60', p11d: 'P11D', other: 'Document' };
export const FOLDERS = { payslip: 'Payslips', p45: 'P45s', p60: 'P60s', p11d: 'P11Ds', other: 'Other' };
// kinds filed by a date (payslips by pay date, P45s by leaving date), rather than by a tax year
export const DATED = new Set(['payslip', 'p45', 'other']);

// what kind of page: a P60, a P11D, or a payslip. Letters can come out spaced ("P 1 1 D"), so the
// text is also checked with its spaces taken out
export function pageKind(text) {
  const t = String(text || ''), tight = t.replace(/\s+/g, '').toLowerCase();
  if (/endofyearcertificate/.test(tight)) return 'p60';
  if (/detailsofemployeeleavingwork/.test(tight) || (/p45/.test(tight) && /leavingdate|dateofleaving|leaving/.test(tight))) return 'p45';
  if (/p11d/.test(tight) || /expenses(and|&)benefits/.test(tight) || /returnofexpenses/.test(tight)) return 'p11d';
  if (/\bp60\b/i.test(t) || /p60/.test(tight)) return 'p60';
  if (/net pay|take home|payslip|pay slip|pay advice|gross pay|pay date|payment date/i.test(t) || /netpay|payslip|grosspay|paydate/.test(tight)) return 'payslip';
  return null;
}
// a payslip's pay date
export function payDate(text) {
  const lines = String(text || '').split(/\r?\n/);
  for (const l of lines) if (/\b(pay|payment|paid|process(?:ed)?|period end(?:ing)?)\s*(date|on)?\b/i.test(l)) { const d = findDates(l); if (d.length) return d[0].iso; }
  const d = findDates(lines.join(' '));
  return d.length ? d[0].iso : null;
}
// a P45's leaving date. The boxes often come out as separate digits ("3 1 0 1 2 0 2 7") or day, month and year
// apart ("31 01 2027"), so the digits after "leaving date" are read as day, month, year
export function leavingDate(text) {
  const t = String(text || '');
  const m = t.match(/(?:leaving\s*date|date\s*of\s*leaving|date\s*left)[^0-9]{0,40}([0-9][0-9\s/.\-]{5,60})/i);
  if (m) {
    const digits = m[1].replace(/[^0-9]/g, '');
    if (digits.length >= 8) { const d = +digits.slice(0, 2), mo = +digits.slice(2, 4), y = +digits.slice(4, 8); if (d >= 1 && d <= 31 && mo >= 1 && mo <= 12 && y > 1990 && y < 2100) return `${y}-${String(mo).padStart(2, '0')}-${String(d).padStart(2, '0')}`; }
    const f = findDates(m[1]); if (f.length) return f[0].iso;
  }
  const after = t.match(/(?:leaving\s*date|date\s*of\s*leaving)[\s\S]{0,60}/i);
  if (after) { const f = findDates(after[0]); if (f.length) return f[0].iso; }
  return null;
}
// a P60's or P11D's tax year (the year starting 6 April), however it's written:
// "6 April 2025 to 5 April 2026", "year ended 5 April 2026", "2025-26", "2025/2026", "tax year 2025 to 2026"
export function docYear(text) {
  const t = String(text || '').replace(/\s+/g, ' ');
  let m = t.match(/5(?:th)?\s*apr(?:il)?\s*(\d{4})/i) || t.replace(/\s+/g, '').match(/5(?:th)?apr(?:il)?(\d{4})/i);
  if (m) return +m[1] - 1;
  m = t.match(/\b(20\d{2})\s*(?:-|–|\/|to)\s*(20\d{2}|\d{2})\b/);
  if (m) { const a = +m[1], b = +m[2] < 100 ? 2000 + +m[2] : +m[2]; if (b === a + 1) return a; }
  m = t.match(/05\/04\/(20\d{2})/);
  if (m) return +m[1] - 1;
  return null;
}

// pages of one PDF grouped into documents: a payslip may run over two pages with the same pay date
export function groupPages(pages) {
  const docs = [];
  pages.forEach((text, i) => {
    const prev = docs[docs.length - 1];
    const kind = pageKind(text) || prev?.kind || 'other';
    if (kind === 'p45') {
      // a P45 comes in parts (1A, 2, 3), each headed P45: they stay together
      const date = leavingDate(text);
      if (prev && prev.kind === 'p45' && (!date || !prev.date || date === prev.date)) { prev.pages.push(i); prev.date = prev.date || date; return; }
      docs.push({ kind, pages: [i], date });
      return;
    }
    if (kind === 'payslip') {
      const date = payDate(text);
      if (prev && prev.kind === 'payslip' && (!date || date === prev.date)) { prev.pages.push(i); return; }
      docs.push({ kind, pages: [i], date });
    } else if (prev && prev.kind === kind && !/\b(P60|P11D)\b/.test(String(text).slice(0, 200))) prev.pages.push(i);
    else if (kind === 'other') docs.push({ kind, pages: [i], date: payDate(text) });
    else { const ty = docYear(text); docs.push({ kind, pages: [i], ty, date: ty != null ? `${ty + 1}-04-05` : null }); }
  });
  return docs;
}
export function fileNameFor(d) {
  if (DATED.has(d.kind)) return `${KINDS[d.kind]} ${d.date || 'undated'}.pdf`;
  return `${KINDS[d.kind]} ${d.ty != null ? tyLabel(d.ty).replace('/', '-') : 'undated'}.pdf`;
}
// your saved documents
export function payDocs(L) {
  const p = L.settings?.pay || {};
  // the version before kept payslips, P60s and P11Ds in separate lists
  const old = [...(p.slips || []).map((s) => ({ id: s.id, kind: 'payslip', date: s.date, file: s.file })), ...(p.p60s || []).map((s) => ({ id: s.id, kind: 'p60', ty: s.ty, date: s.ty != null ? `${s.ty + 1}-04-05` : null, file: s.file })), ...(p.p11ds || []).map((s) => ({ id: s.id, kind: 'p11d', ty: s.ty, date: s.ty != null ? `${s.ty + 1}-04-05` : null, file: s.file }))];
  return [...(p.docs || []), ...old.filter((o) => o.file && !(p.docs || []).some((d) => d.file?.path === o.file.path))];
}
// grouped by tax year, newest first; in each, P60, P45 and P11D, then payslips newest first
export function byTaxYear(docs) {
  const years = new Map();
  for (const d of docs) {
    const y = d.date ? taxYearOfDate(d.date) : d.ty ?? null;
    const k = y ?? 'undated';
    if (!years.has(k)) years.set(k, { y, label: y != null ? tyLabel(y) : 'No date', docs: [] });
    years.get(k).docs.push(d);
  }
  const order = { p60: 0, p45: 1, p11d: 2, payslip: 3, other: 4 };
  for (const r of years.values()) r.docs.sort((a, b) => order[a.kind] - order[b.kind] || (b.date || '').localeCompare(a.date || ''));
  return [...years.values()].sort((a, b) => (b.y ?? -1) - (a.y ?? -1));
}
