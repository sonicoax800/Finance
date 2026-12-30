// This tax year's allowances in one place, with suggestions worth acting on before 5 April. Pure logic, amounts in pence.
import { taxYearOf, taxYearRange, taxYearLabel, taxYearReport, PSA, dividendAllowance, ISA_ALLOWANCE, isTaxFree, toBase, currencyOf } from './ledger.js';
import { cgtReport, holdings, valueOf } from './invest.js';
import { allowanceSummary } from './retire.js';
import { giftsRegister, ANNUAL_EXEMPTION } from './taxplan.js';
import { estimateTax } from './tax.js';

const gbp = (p) => '£' + Math.round((p || 0) / 100).toLocaleString('en-GB');
const units = (u) => (Number.isInteger(u) ? u.toLocaleString('en-GB') : (+u.toFixed(3)).toLocaleString('en-GB'));

// Annual gift exemption for tax year y: this year's £3,000 plus last year's unused part.
export function giftRoom(gifts, y) {
  const start = taxYearRange(y)[0];
  const before = giftsRegister((gifts || []).filter((g) => g.date < start), start);
  const carry = Math.max(0, ANNUAL_EXEMPTION - (before.used.get(y - 1) || 0));
  const all = giftsRegister((gifts || []).filter((g) => g.date <= taxYearRange(y)[1]), start);
  const usedNow = (all.used.get(y) || 0) + (all.used.get(y - 1) || 0) - (before.used.get(y - 1) || 0);
  return { limit: ANNUAL_EXEMPTION + carry, used: usedNow, carry, left: Math.max(0, ANNUAL_EXEMPTION + carry - usedNow) };
}

// The most of one holding that can move into an ISA with its gain covered by the exemption left.
export function bedAndIsa(L, today, aeaLeft, isaLeft) {
  if (aeaLeft <= 0 || isaLeft <= 0) return null;
  let best = null;
  for (const a of L.accounts.filter((x) => !x.closed && x.type === 'investment' && !isTaxFree(x))) {
    for (const h of holdings(L, a.id, today)) {
      if (!(h.units > 0) || h.price == null || h.gain <= 0) continue;
      const per = h.value / h.units, gainPer = h.gain / h.units;
      let n = Math.min(h.units, aeaLeft / gainPer, isaLeft / per);
      n = n >= h.units ? h.units : Math.floor(n);
      if (n < 1) continue;
      const gain = Math.round(n * gainPer);
      if (!best || gain > best.gain) best = { account: a, sec: h.sec, units: n, all: n === h.units, held: h.units, gain, value: Math.round(n * per) };
    }
  }
  return best;
}

export function allowances(L, today) {
  const y = taxYearOf(today);
  const end = taxYearRange(y)[1];
  const days = Math.max(0, Math.round((Date.parse(end) - Date.parse(today)) / 86400000));
  const rep = taxYearReport(L, y);
  const cg = cgtReport(L, y);
  const pa = allowanceSummary(L, today);
  const other = L.settings?.income?.[y] ?? null;
  const band = other != null
    ? estimateTax(y, { other, savings: Math.max(0, rep.interest), dividends: Math.max(0, rep.dividend), scot: !!L.settings?.scottish }).band
    : L.settings?.taxBand || 'basic';
  const psa = PSA[band];
  const divA = dividendAllowance(y);
  const gifts = giftRoom(L.settings?.estate?.gifts, y);
  const isaLeft = Math.max(0, ISA_ALLOWANCE - rep.isaSubs);
  const aeaLeft = Math.max(0, cg.aea - Math.max(0, cg.net));
  const penLeft = Math.max(0, pa.current.allowance - pa.current.contributions);

  const rows = [
    { id: 'isa', name: 'ISA', used: rep.isaSubs, limit: ISA_ALLOWANCE, href: '#/reports/tax' },
    { id: 'pension', name: pa.mpaa ? 'Pension (money purchase limit)' : 'Pension', used: pa.current.contributions, limit: pa.current.allowance, href: '#/retire',
      note: pa.mpaa ? 'No carry forward once you have taken taxable money from a pot' : pa.carryForward > 0 ? `Plus ${gbp(pa.carryForward)} to carry forward from the last three years` : '' },
    { id: 'cgt', name: 'Capital gains exemption', used: Math.max(0, cg.net), limit: cg.aea, href: '#/reports/tax', note: cg.net < 0 ? `${gbp(-cg.net)} of losses so far, which you can carry forward` : '' },
    { id: 'div', name: 'Dividend allowance', used: rep.dividend, limit: divA, href: '#/reports/tax', note: 'Dividends outside ISAs and pensions' },
    { id: 'psa', name: 'Savings interest, tax-free', used: rep.interest, limit: psa, href: '#/reports/tax',
      note: psa === 0 ? 'No savings allowance at the additional rate' : `The personal savings allowance at the ${band} rate. Interest outside ISAs` },
    { id: 'gifts', name: 'Gifts', used: gifts.used, limit: gifts.limit, href: '#/gifts',
      note: gifts.carry > 0 ? `This year's ${gbp(ANNUAL_EXEMPTION)}, plus last year's unused ${gbp(gifts.carry)}` : `This year's ${gbp(ANNUAL_EXEMPTION)}` },
  ];
  for (const r of rows) {
    r.left = Math.max(0, r.limit - r.used);
    r.over = Math.max(0, r.used - r.limit);
    r.pct = r.limit ? Math.min(100, Math.round((r.used / r.limit) * 100)) : r.used > 0 ? 100 : 0;
    r.state = r.over > 0 ? 'over' : r.limit && r.used / r.limit >= 0.8 && ['psa', 'div', 'cgt'].includes(r.id) ? 'near' : 'ok';
    if (r.id === 'psa' && r.state !== 'ok') r.warn = r.over > 0 ? `${gbp(r.over)} over: the rest is taxed at your ${band} rate` : `Nearly used: interest above ${gbp(r.limit)} is taxed`;
    if (r.id === 'div' && r.over > 0) r.warn = `${gbp(r.over)} over: the rest is taxed`;
    if (r.id === 'cgt' && r.over > 0) r.warn = `${gbp(r.over)} over: tax is due on your return`;
    if (r.id === 'pension' && r.over > 0) r.warn = `${gbp(r.over)} over this year's limit${pa.mpaa ? '' : ', before carry forward'}`;
  }

  // ---- suggestions, biggest first
  const out = [];
  const taxableCash = L.accounts.filter((a) => !a.closed && a.type === 'savings' && !isTaxFree(a))
    .map((a) => ({ a, v: Math.max(0, toBase(L, valueOf(L, a.id, today), currencyOf(L, a.id))) })).filter((x) => x.v > 0).sort((p, q) => q.v - p.v);
  if (isaLeft > 0) {
    const from = taxableCash[0];
    out.push({ id: 'isa', title: `Put ${gbp(isaLeft)} more into your ISA`, tag: 'tax-free',
      body: `${gbp(rep.isaSubs)} of this year's ${gbp(ISA_ALLOWANCE)} used. Unused allowance can't be carried forward.${from ? ` From ${from.a.name}, for example, whose interest is taxable.` : ''}`,
      href: from ? `#/acct/${from.a.id}` : '#/reports/tax', link: from ? `Open ${from.a.name}` : 'See ISA payments', size: isaLeft });
  }
  const bed = bedAndIsa(L, today, aeaLeft, isaLeft);
  if (bed) {
    const code = (bed.sec?.ticker || '').replace(/\.(LON|LSE|L)$/i, '') || bed.sec?.name || 'shares';
    out.push({ id: 'bed', title: `Move ${bed.all ? 'your' : units(bed.units)} ${code} into your ISA, tax-free`, tag: `${gbp(bed.gain)} gain`,
      body: `Sell ${bed.all ? 'all ' + units(bed.units) : units(bed.units) + ' of your ' + units(bed.held)} ${code} in ${bed.account.name} and buy them back in your ISA ("bed and ISA"). The ${gbp(bed.gain)} gain is covered by this year's ${gbp(cg.aea)} exemption, and future growth and dividends are tax-free. It uses about ${gbp(bed.value)} of your ISA allowance. Most ISA providers do both in one step; paper share certificates need moving onto their platform first.`,
      href: bed.sec ? `#/security/${bed.sec.id}` : '#/shares', link: 'See the holding', size: bed.gain * 2 });
  } else if (aeaLeft > 0 && isaLeft === 0) {
    const gains = L.accounts.filter((a) => !a.closed && a.type === 'investment' && !isTaxFree(a)).flatMap((a) => holdings(L, a.id, today)).reduce((s, h) => s + Math.max(0, h.gain), 0);
    if (gains > 0) out.push({ id: 'cgt', title: `Use your ${gbp(aeaLeft)} gains exemption`, tag: 'saves tax later',
      body: `You have about ${gbp(gains)} of gains in taxable investments. Selling enough to use the exemption, and buying back after 30 days, resets their cost so less is taxed later.`, href: '#/shares', link: 'See your shares', size: aeaLeft });
  }
  const totalPen = pa.available;
  if (totalPen > 0 && band !== 'basic') {
    out.push({ id: 'pension', title: 'Pay more into a pension', tag: band === 'higher' ? '40% relief' : '45% relief',
      body: `Up to ${gbp(penLeft)} left this year${pa.mpaa ? '' : pa.carryForward > 0 ? `, plus ${gbp(pa.carryForward)} unused from the last three years` : ''}. You can only get relief on up to what you earn in the year.${pa.mpaa ? '' : ' Once you take taxable money from a pot, the limit drops to £10,000.'}`,
      href: '#/retire', link: 'See the allowance', size: Math.min(totalPen, 2000000) });
  }
  if (!pa.mpaa && pa.expiring > 0 && pa.previous.length) out.push({ id: 'carry', title: `${gbp(pa.expiring)} of pension allowance from ${taxYearLabel(pa.previous[0].year)} ends on 5 April`, tag: 'use or lose',
    body: 'Unused allowance carries forward for three years. It needs earnings at least as large as what you pay in.', href: '#/retire', link: 'See the allowance', size: pa.expiring / 5 });
  const psaRow = rows.find((r) => r.id === 'psa');
  if (psaRow.state !== 'ok' && taxableCash.length) out.push({ id: 'psa', title: psaRow.over ? `Interest is ${gbp(psaRow.over)} over your savings allowance` : 'Your savings allowance is nearly used', tag: 'taxed interest',
    body: `${gbp(rep.interest)} of interest outside ISAs so far. Moving savings into a cash ISA${isaLeft > 0 ? `, where you have ${gbp(isaLeft)} of room,` : ''} keeps future interest tax-free.`, href: '#/reports/tax', link: 'See interest by account', size: psaRow.used });
  const divRow = rows.find((r) => r.id === 'div');
  if (divRow.over > 0) out.push({ id: 'div', title: `Dividends are ${gbp(divRow.over)} over the ${gbp(divA)} allowance`, tag: 'taxed',
    body: `Holding shares and funds in an ISA or pension keeps dividends tax-free${bed ? '. The bed and ISA above helps' : ''}.`, href: '#/reports/tax', link: 'See dividends', size: divRow.over });
  if (gifts.left > 0 && (L.settings?.estate?.gifts || []).length) out.push({ id: 'gifts', title: `You can give ${gbp(gifts.left)} free of inheritance tax`, tag: 'gifts',
    body: `This year's annual exemption${gifts.carry ? ', with last year\u2019s unused part, which is lost on 5 April' : ''}. Gifts of up to £250 a person and regular gifts out of income are on top.`, href: '#/gifts', link: 'Record a gift', size: gifts.left / 4 });
  out.sort((a, b) => b.size - a.size);
  return { year: y, end, days, band, bandKnown: other != null || !!L.settings?.taxBand, rows, suggestions: out, mpaa: pa.mpaa };
}
