// Payslips, P60s and P11Ds: a PDF's pages sorted into documents, each named by its pay date or
// tax year, so a big PDF can be split into one PDF for each. Read on the device; nothing is analysed.
import { findDates } from './penstatement.js';

export const taxYearOfDate = (iso) => (iso.slice(5) >= '04-06' ? +iso.slice(0, 4) : +iso.slice(0, 4) - 1);
export const tyLabel = (y) => `${y}/${String((y + 1) % 100).padStart(2, '0')}`;
export const KINDS = { payslip: 'Payslip', p60: 'P60', p11d: 'P11D' };

// what kind of page: a P60, a P11D, or a payslip
export function pageKind(text) {
  const t = String(text || '');
  if (/\bP60\b/i.test(t) || /end of year certificate/i.test(t)) return 'p60';
  if (/\bP11D\b/i.test(t) || (/expenses and benefits/i.test(t) && /cash equivalent/i.test(t))) return 'p11d';
  if (/net pay|take home|payslip|pay advice|gross pay|pay date|payment date/i.test(t)) return 'payslip';
  return null;
}
// a payslip's pay date
export function payDate(text) {
  const lines = String(text || '').split(/\r?\n/);
  for (const l of lines) if (/\b(pay|payment|paid|process(?:ed)?|period end(?:ing)?)\s*(date|on)?\b/i.test(l)) { const d = findDates(l); if (d.length) return d[0].iso; }
  const d = findDates(lines.join(' '));
  return d.length ? d[0].iso : null;
}
// a P60's or P11D's tax year (the year starting 6 April)
export function docYear(text) {
  const m = String(text || '').match(/5(?:th)? april\s*(\d{4})/i);
  return m ? +m[1] - 1 : null;
}

// pages of one PDF grouped into documents: a payslip may run over two pages with the same pay date
export function groupPages(pages) {
  const docs = [];
  pages.forEach((text, i) => {
    const prev = docs[docs.length - 1];
    const kind = pageKind(text) || prev?.kind || 'payslip';
    if (kind === 'payslip') {
      const date = payDate(text);
      if (prev && prev.kind === 'payslip' && (!date || date === prev.date)) { prev.pages.push(i); return; }
      docs.push({ kind, pages: [i], date });
    } else if (prev && prev.kind === kind && !/\b(P60|P11D)\b/.test(String(text).slice(0, 200))) prev.pages.push(i);
    else { const ty = docYear(text); docs.push({ kind, pages: [i], ty, date: ty != null ? `${ty + 1}-04-05` : null }); }
  });
  return docs;
}
export function fileNameFor(d) {
  if (d.kind === 'payslip') return `Payslip ${d.date || 'undated'}.pdf`;
  return `${KINDS[d.kind]} ${d.ty != null ? tyLabel(d.ty).replace('/', '-') : 'undated'}.pdf`;
}
// your saved documents
export function payDocs(L) {
  const p = L.settings?.pay || {};
  // the version before kept payslips, P60s and P11Ds in separate lists
  const old = [...(p.slips || []).map((s) => ({ id: s.id, kind: 'payslip', date: s.date, file: s.file })), ...(p.p60s || []).map((s) => ({ id: s.id, kind: 'p60', ty: s.ty, date: s.ty != null ? `${s.ty + 1}-04-05` : null, file: s.file })), ...(p.p11ds || []).map((s) => ({ id: s.id, kind: 'p11d', ty: s.ty, date: s.ty != null ? `${s.ty + 1}-04-05` : null, file: s.file }))];
  return [...(p.docs || []), ...old.filter((o) => o.file && !(p.docs || []).some((d) => d.file?.path === o.file.path))];
}
// grouped by tax year, newest first; in each, P60 and P11D, then payslips newest first
export function byTaxYear(docs) {
  const years = new Map();
  for (const d of docs) {
    const y = d.date ? taxYearOfDate(d.date) : d.ty ?? null;
    const k = y ?? 'undated';
    if (!years.has(k)) years.set(k, { y, label: y != null ? tyLabel(y) : 'No date', docs: [] });
    years.get(k).docs.push(d);
  }
  const order = { p60: 0, p11d: 1, payslip: 2 };
  for (const r of years.values()) r.docs.sort((a, b) => order[a.kind] - order[b.kind] || (b.date || '').localeCompare(a.date || ''));
  return [...years.values()].sort((a, b) => (b.y ?? -1) - (a.y ?? -1));
}
