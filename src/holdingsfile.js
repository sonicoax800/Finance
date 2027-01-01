// A fund company's holdings file (iShares CSV, Vanguard and L&G Excel, and others like them), read on the
// device into a fund's contents: holdings with their %, and the regions and industries worked out from all of them.
import { parseDate } from './ledger.js';
import { REGIONS } from './funds.js';

const norm = (s) => String(s ?? '').toLowerCase().replace(/\s+/g, ' ').trim();
const NAME = [/^(holding|security|issuer|stock|company|instrument|constituent)\s*name$/, /^name$/, /^(holding|security|description|issuer|investment)$/, /name|holding|security|description/];
const WEIGHT = [/^weight\s*\(%\)$/, /^%\s*of\s*(market\s*value|fund|net\s*assets|portfolio|nav)$/, /^(weight|weighting|% weight|portfolio weight|% of assets|allocation)(\s*\(%\))?$/, /weight|% of|percent/];
const SECTOR = [/^(sector|industry|gics sector|icb industry)$/, /sector|industry/];
const COUNTRY = [/^(location|country|country of risk|domicile|region|market)$/, /location|country/];
const ASSET = [/^asset\s*class$/, /asset class|asset type|security type/];
const pick = (h, res, used) => { for (const re of res) { const i = h.findIndex((x, k) => !used.has(k) && re.test(x)); if (i >= 0) { used.add(i); return i; } } return -1; };

export function findHoldingsHeader(rows) {
  for (let i = 0; i < Math.min(rows.length, 40); i++) {
    const h = (rows[i] || []).map(norm);
    const used = new Set();
    if (pick(h, NAME, used) >= 0 && pick(h, WEIGHT.slice(0, 3), used) >= 0) return i;
  }
  return -1;
}
const COUNTRY_REGION = [
  ['UK', /^(united kingdom|uk|gb|great britain|england|scotland|jersey|guernsey|isle of man)$/],
  ['North America', /^(united states|usa|us|united states of america|canada|ca|bermuda)$/],
  ['Japan', /^(japan|jp)$/],
  ['Asia Pacific', /^(australia|au|new zealand|nz|hong kong|hk|singapore|sg)$/],
  ['Emerging markets', /^(china|cn|india|in|taiwan|tw|korea|korea \(south\)|south korea|kr|brazil|br|mexico|mx|south africa|za|saudi arabia|sa|indonesia|id|thailand|th|malaysia|my|philippines|ph|chile|cl|poland|pl|turkey|tr|united arab emirates|ae|qatar|qa|kuwait|kw|peru|pe|colombia|co|greece|gr|hungary|hu|czech republic|cz|egypt|eg)$/],
  ['Europe', /^(france|fr|germany|de|switzerland|ch|netherlands|nl|sweden|se|denmark|dk|spain|es|italy|it|finland|fi|belgium|be|norway|no|ireland|ie|austria|at|portugal|pt|luxembourg|lu|european union|eurozone|europe)$/],
];
export const regionOfCountry = (c) => { const n = norm(c).replace(/[^a-z() ]/g, '').trim(); if (!n) return null; for (const [r, re] of COUNTRY_REGION) if (re.test(n)) return r; return 'Other'; };
const num = (v) => { if (typeof v === 'number') return v; const s = String(v ?? '').replace(/[%,\s]/g, ''); const n = parseFloat(s); return Number.isFinite(n) ? n : null; };
const title = (s) => String(s).toLowerCase().replace(/\b\w/g, (c) => c.toUpperCase()).replace(/\bAnd\b/g, 'and');

// rows: array of arrays of cells (from a CSV or a sheet)
export function readHoldings(rows) {
  const hi = findHoldingsHeader(rows);
  if (hi < 0) return { ok: false, why: 'columns' };
  const h = rows[hi].map(norm), used = new Set();
  const ci = { name: pick(h, NAME, used), weight: pick(h, WEIGHT, used), sector: pick(h, SECTOR, used), country: pick(h, COUNTRY, used), asset: pick(h, ASSET, used) };
  let date = null;
  for (let i = 0; i <= hi && !date; i++) for (const c of rows[i] || []) { const s = String(c ?? ''); if (/as (of|at)|date/i.test(s) || /\d{4}/.test(s)) { const m = s.match(/(\d{1,2}[\s/.-][A-Za-z0-9]{1,9}[\s/.-]\d{2,4}|[A-Za-z]{3,9}\.? \d{1,2},? \d{4}|\d{4}-\d{2}-\d{2})/); const d = m && parseDate(m[1].replace(/,/g, '').replace(/^([A-Za-z]{3,9})\.? (\d{1,2}) (\d{4})$/, '$2 $1 $3')); if (d) { date = d; break; } } }
  const out = [];
  for (let r = hi + 1; r < rows.length; r++) {
    const x = rows[r] || [];
    const name = String(x[ci.name] ?? '').trim(), w = num(x[ci.weight]);
    if (!name || w == null) { if (out.length && !name && x.every((c) => c == null || String(c).trim() === '')) continue; continue; }
    if (/^total|^cash total|^net assets/i.test(name)) continue;
    out.push({ name, pct: w, sector: ci.sector >= 0 ? String(x[ci.sector] ?? '').trim() : '', country: ci.country >= 0 ? String(x[ci.country] ?? '').trim() : '', asset: ci.asset >= 0 ? String(x[ci.asset] ?? '').trim() : '' });
  }
  if (!out.length) return { ok: false, why: 'rows' };
  // weights given as fractions (0.0412) rather than % (4.12)
  const sum = out.reduce((s, x) => s + x.pct, 0);
  if (sum > 0 && sum < 1.5) for (const x of out) x.pct *= 100;
  const regions = {}, sectors = {};
  let rAll = 0, sAll = 0;
  for (const x of out) {
    if (x.pct <= 0) continue;
    const cash = /cash|money market|derivative|futures?|fx/i.test(x.asset || '') && !/equity/i.test(x.asset);
    const reg = cash ? null : regionOfCountry(x.country);
    if (reg) { regions[reg] = (regions[reg] || 0) + x.pct; rAll += x.pct; }
    const sec = cash ? 'Cash and other' : x.sector && !/^-+$/.test(x.sector) ? title(x.sector) : '';
    if (sec) { sectors[sec] = (sectors[sec] || 0) + x.pct; sAll += x.pct; }
  }
  const round = (o) => Object.fromEntries(Object.entries(o).map(([k, v]) => [k, +v.toFixed(1)]).sort((a, b) => b[1] - a[1]));
  const top = out.filter((x) => x.pct > 0 && !/cash|derivative|futures?/i.test(x.asset || '')).sort((a, b) => b.pct - a.pct).slice(0, 200).map((x) => ({ name: x.name, pct: +x.pct.toFixed(3) }));
  return { ok: true, count: out.length, look: { holdings: top, regions: rAll > 0 ? round(regions) : undefined, sectors: sAll > 0 ? round(sectors) : undefined, date, source: 'file', count: out.length } };
}
export { REGIONS };
