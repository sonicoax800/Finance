// Pension statements: find the pot's value and its date, and any charge, plan number or yearly pension,
// in the text of a PDF or screenshot. Read on the device; the file itself is never sent anywhere.

const MONTHS = { jan: 1, feb: 2, mar: 3, apr: 4, may: 5, jun: 6, jul: 7, aug: 8, sep: 9, sept: 9, oct: 10, nov: 11, dec: 12 };
const PROVIDERS = ['Standard Life', 'Royal London', 'Aviva', 'Legal & General', 'Legal and General', 'Scottish Widows', 'Aegon', 'Fidelity', 'Hargreaves Lansdown', 'AJ Bell', 'Vanguard', 'Nest', 'Prudential', 'M&G', 'Interactive Investor', 'PensionBee', 'Phoenix', 'Zurich', "People's Pension", 'Smart Pension', 'Now Pensions', 'Quilter', 'Transact', 'Nutmeg', 'True Potential', 'Canada Life', 'Just', 'Lloyds', 'Barclays', 'HSBC', 'Santander', 'Mercer', 'Willis Towers Watson', 'Hymans', 'Capita', 'Equiniti', 'Civil Service Pension', 'NHS Pension', 'Teachers Pension', 'Local Government Pension', 'USS', 'Railpen', 'BT Pension'];
const pad = (n) => String(n).padStart(2, '0');

// dates as statements write them: 31 March 2026, 31st Mar 2026, 31/03/2026, 31.03.26, 2026-03-31
export function findDates(line) {
  const out = [];
  const add = (y, m, d, i) => {
    if (y < 100) y += 2000;
    if (m >= 1 && m <= 12 && d >= 1 && d <= 31 && y >= 1990 && y <= 2100) out.push({ iso: `${y}-${pad(m)}-${pad(d)}`, i });
  };
  let m;
  const words = /\b(\d{1,2})(?:st|nd|rd|th)?[\s\-.]+(jan|feb|mar|apr|may|jun|jul|aug|sept?|oct|nov|dec)[a-z]*\.?,?[\s\-.]+(\d{4}|\d{2})\b/gi;
  while ((m = words.exec(line))) add(+m[3], MONTHS[m[2].toLowerCase()], +m[1], m.index);
  const monthFirst = /\b(jan|feb|mar|apr|may|jun|jul|aug|sept?|oct|nov|dec)[a-z]*\.?\s+(\d{1,2})(?:st|nd|rd|th)?,?\s+(\d{4})\b/gi;
  while ((m = monthFirst.exec(line))) add(+m[3], MONTHS[m[1].toLowerCase()], +m[2], m.index);
  const nums = /\b(\d{1,2})[/.\-](\d{1,2})[/.\-](\d{4}|\d{2})\b/g;
  while ((m = nums.exec(line))) add(+m[3], +m[2], +m[1], m.index);
  const isoRe = /\b(\d{4})-(\d{2})-(\d{2})\b/g;
  while ((m = isoRe.exec(line))) add(+m[1], +m[2], +m[3], m.index);
  return out.sort((a, b) => a.i - b.i);
}
// money: £330,123.45, £ 330123, 330,123.45 GBP
export function findAmounts(line) {
  const out = [];
  const re = /(?:£\s?(\d{1,3}(?:,\d{3})+|\d+)(?:\.(\d{2}))?|\b(\d{1,3}(?:,\d{3})+|\d+)(?:\.(\d{2}))?\s?(?:GBP|gbp)\b)/g;
  let m;
  while ((m = re.exec(line))) {
    const whole = (m[1] || m[3]).replace(/,/g, ''), pence = m[2] || m[4] || '00';
    out.push({ pence: +whole * 100 + +pence, i: m.index });
  }
  return out;
}

const VALUE_WORDS = [
  [/\btotal (?:fund |plan |pot |pension |policy |portfolio |account )?value\b/i, 10],
  [/\b(?:fund|plan|pot|pension|policy|portfolio|account|investment|drawdown) value\b/i, 9],
  [/\bvalue of (?:your |the )?(?:pension|plan|pot|fund|policy|investments?|savings)s?\b/i, 9],
  [/\b(?:current|total) value\b/i, 8],
  [/\byour (?:pension )?pot\b/i, 6],
  [/\bvaluation\b/i, 5],
  [/\bvalue (?:on|at|as at|as of)\b/i, 6],
  [/\btransfer value\b/i, 4],
  [/\bclosing (?:value|balance)\b/i, 8],
  [/\bvalue\b/i, 2],
];
const NOT_VALUE = /contribut|paid in|payments? in|charges?\b|fees?\b|projected|projection|illustrat|at age \d|at (?:your )?(?:selected |normal )?retirement|estimated|tax relief|allowance|withdraw|lump sum|annuity|income|per (?:year|annum|month)|a year|each year|opening|previous|last year|growth|switch|death benefit|life cover/i;

export function parsePensionStatement(text) {
  const lines = String(text || '').split(/\r?\n/).map((l) => l.replace(/\s+/g, ' ').trim()).filter(Boolean);
  const all = lines.join(' ');
  const isPension = /pension|retirement|drawdown|\bSIPP\b|annuity|crystallis/i.test(all);
  // the statement's own date: "as at", "valuation date", "statement date"
  let asAt = null;
  for (const l of lines) {
    if (/\b(?:as at|as of|valuation date|statement date|value(?:d)? (?:on|at)|date of (?:statement|valuation)|period end(?:ing)?|statement period|to)\b/i.test(l)) {
      const d = findDates(l); if (d.length) { asAt = d[d.length - 1].iso; if (/as at|as of|valuation|statement date/i.test(l)) break; }
    }
  }
  // the best line for the pot's value
  const cands = [];
  lines.forEach((l, i) => {
    let score = 0;
    for (const [re, w] of VALUE_WORDS) if (re.test(l)) { score = Math.max(score, w); }
    if (!score) return;
    if (NOT_VALUE.test(l) && score < 9) score -= 6;
    else if (NOT_VALUE.test(l)) score -= 3;
    let amts = findAmounts(l), from = l;
    if (!amts.length && lines[i + 1]) { amts = findAmounts(lines[i + 1]); from = lines[i + 1]; score -= 1; }
    if (!amts.length) return;
    const big = amts.filter((a) => a.pence >= 10000);
    if (!big.length) return;
    // two values on one line (last year and this year): the later one, usually printed last
    const pick = big[big.length - 1];
    const dates = findDates(l);
    cands.push({ score, value: pick.pence, date: dates.length ? dates[dates.length - 1].iso : null, line: from === l ? l : `${l} ${from}` });
  });
  cands.sort((a, b) => b.score - a.score || (b.date || '').localeCompare(a.date || '') || b.value - a.value);
  const best = cands[0] && cands[0].score > 1 ? cands[0] : null;
  // charges, plan number, provider, and a final salary pension's yearly amount
  const chargeM = all.match(/(?:annual management charge|\bAMC\b|total (?:annual |ongoing )?charges?|ongoing charges? (?:figure)?|\bOCF\b|plan charge|product charge|annual charge|scheme charge)[^%]{0,60}?(\d{1,2}(?:\.\d{1,3})?)\s?%/i);
  const policyM = all.match(/\b(?:plan|policy|member(?:ship)?|account|scheme reference|your reference|customer)\s*(?:number|no\.?|ref(?:erence)?|id)\s*[:\-]?\s*([A-Z0-9][A-Z0-9\-/]{4,19})\b/i);
  const reOf = (p) => new RegExp(`(?:^|[^A-Za-z])${p.replace(/[.*+?^${}()|[\]\\]/g, '\\$&').replace(/ /g, '\\s+')}(?![A-Za-z])`, 'i');
  const provider = PROVIDERS.find((p) => reOf(p).test(all)) || null;
  // a final salary pension: the yearly pension at normal pension age, and what's built up so far
  let dbAnnual = null, dbBuilt = null;
  if (!best || /final salary|defined benefit|career average|benefit statement|pensionable service/i.test(all)) {
    for (const l of lines) {
      if (/state pension|lump sum/i.test(l)) continue;
      const a = findAmounts(l).filter((x) => x.pence >= 10000); if (!a.length) continue;
      if (dbAnnual == null && /pension\b.*\b(?:at|from) (?:your )?normal (?:pension|retirement) (?:age|date)|\bannual pension at\b/i.test(l)) dbAnnual = a[0].pence;
      else if (dbBuilt == null && /pension\b.*\b(?:built up|accrued|earned)\b|\b(?:built up|accrued) pension\b/i.test(l)) dbBuilt = a[0].pence;
    }
  }
  const npa = all.match(/normal (?:pension|retirement) age\s*(?:of|is|:)?\s*\(?(\d{2})\)?/i);
  let dbLump = null;
  if (dbAnnual != null || dbBuilt != null) for (const l of lines) { if (/lump sum/i.test(l)) { const a = findAmounts(l).filter((x) => x.pence >= 10000); if (a.length) { dbLump = a[0].pence; break; } } }
  return {
    npaAge: npa ? +npa[1] : null, dbLump,
    isPension, value: best?.value ?? null, date: best?.date || asAt, asAt, line: best?.line || null,
    others: cands.slice(1, 4).map((c) => ({ value: c.value, line: c.line })),
    charge: chargeM ? +chargeM[1] : null, policy: policyM ? policyM[1] : null, provider, dbAnnual, dbBuilt,
  };
}

// which of your pension accounts it's for: the plan number first, then the provider's name
export function matchPensionAccount(accounts, found) {
  const pens = accounts.filter((a) => !a.closed && a.type === 'pension');
  const digits = (s) => String(s || '').replace(/[^A-Za-z0-9]/g, '').toUpperCase();
  if (found.policy) {
    const p = digits(found.policy);
    const hit = pens.find((a) => a.number && (digits(a.number).endsWith(p.slice(-4)) || p.endsWith(digits(a.number).slice(-4))) && digits(a.number).length >= 4);
    if (hit) return { id: hit.id, by: 'number' };
  }
  if (found.provider) {
    const first = found.provider.toLowerCase().split(/\s+/)[0];
    const hits = pens.filter((a) => `${a.name} ${a.institution || ''}`.toLowerCase().includes(first));
    if (hits.length === 1) return { id: hits[0].id, by: 'provider' };
  }
  return null;
}
