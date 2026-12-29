// UK income tax on savings and dividends, and capital gains tax. England, Wales and
// Northern Ireland bands. A guide only: check gov.uk each April, as Budgets change these.
// Amounts in pence.

export function taxRates(y) {
  return {
    personalAllowance: 1257000,
    taperFrom: 10000000, // allowance falls £1 for every £2 over £100,000
    basicBand: 3770000,
    higherLimit: 12514000,
    nonSavings: [0.2, 0.4, 0.45],
    // 2027/28 onwards: 24/44/49 announced at Budget 2026 (28 Oct 2026), replacing 22/42/47 set by Finance Act 2026.
    savings: y >= 2027 ? [0.24, 0.44, 0.49] : [0.2, 0.4, 0.45],
    dividends: y >= 2026 ? [0.1075, 0.3575, 0.3935] : y >= 2022 ? [0.0875, 0.3375, 0.3935] : [0.075, 0.325, 0.381],
    startingRateSavings: 500000,
    psa: { basic: 100000, higher: 50000, additional: 0 },
    dividendAllowance: y >= 2024 ? 50000 : y === 2023 ? 100000 : y >= 2018 ? 200000 : 500000,
    cgt: y >= 2025 ? [0.18, 0.24] : y === 2024 ? [0.18, 0.24] : [0.1, 0.2],
    cgtExempt: y >= 2024 ? 300000 : y === 2023 ? 600000 : y >= 2020 ? 1230000 : 1200000,
  };
}

// Scottish rates on earnings and pensions (not savings or dividends, which use the UK rates and bands).
// Limits are on taxable income, above the personal allowance, as the Scottish Rate Resolution sets them.
// 2026/27 from the Scottish Budget of 13 January 2026; 2027/28 as proposed at the Scottish Budget 2027-28
// (Higher, Advanced and Top thresholds frozen to 2028/29). Later years: as 2027/28.
export function scottishRates(y) {
  const limits = y >= 2027 ? [410600, 1754700, 3109200, 6243000, 12514000]
    : y === 2026 ? [396700, 1695600, 3109200, 6243000, 12514000]
    : y === 2025 ? [282700, 1492100, 3109200, 6243000, 12514000]
    : [230600, 1399100, 3109200, 6243000, 12514000];
  return { limits, rates: [0.19, 0.2, 0.21, 0.42, 0.45, 0.48], higherFrom: limits[2] };
}
function scottishTax(y, taxable) {
  const { limits, rates } = scottishRates(y);
  let tax = 0, low = 0;
  for (let i = 0; i < rates.length && taxable > low; i++) { const hi = limits[i] ?? Infinity; tax += (Math.min(taxable, hi) - low) * rates[i]; low = hi; }
  return tax;
}

// other: gross non-savings income (salary, pensions, rent); savings; dividends; gains: net taxable gain before exemption.
// scot: a Scottish taxpayer (Scottish rates on other income).
export function estimateTax(y, { other = 0, savings = 0, dividends = 0, gains = 0, scot = false }) {
  const R = taxRates(y);
  const total = other + savings + dividends;
  const pa = Math.max(0, R.personalAllowance - Math.max(0, Math.floor((total - R.taperFrom) / 2)));
  // Personal allowance goes against other income first, then savings, then dividends.
  let paLeft = pa;
  const use = (x) => { const u = Math.min(x, paLeft); paLeft -= u; return x - u; };
  const tOther = use(other), tSav = use(savings), tDiv = use(dividends);
  const taxableTotal = tOther + tSav + tDiv;
  const band = taxableTotal > R.higherLimit ? 'additional' : taxableTotal > R.basicBand ? 'higher' : 'basic';
  const bands = [R.basicBand, R.higherLimit, Infinity];
  let pos = 0; // how far up the bands we are
  const slice = (amount, rates) => {
    let tax = 0, left = amount;
    const parts = [];
    for (let i = 0; i < 3 && left > 0; i++) {
      const room = Math.max(0, bands[i] - pos);
      const take = Math.min(left, room);
      if (take > 0) { tax += take * rates[i]; parts.push({ rate: rates[i], amount: take }); pos += take; left -= take; }
    }
    return { tax, parts };
  };
  const zero = (amount) => { pos += amount; };
  // Other income
  const oth = slice(tOther, R.nonSavings);
  if (scot) oth.tax = scottishTax(y, tOther);
  // Savings: starting rate band, then personal savings allowance, both at 0% but using the bands
  const start = Math.max(0, R.startingRateSavings - tOther);
  const sStart = Math.min(tSav, start); zero(sStart);
  const psa = R.psa[band];
  const sPsa = Math.min(tSav - sStart, psa); zero(sPsa);
  const sav = slice(tSav - sStart - sPsa, R.savings);
  // Dividends: allowance at 0%, the rest at dividend rates
  const dAllow = Math.min(tDiv, R.dividendAllowance); zero(dAllow);
  const div = slice(tDiv - dAllow, R.dividends);
  // Capital gains: exemption first, then 18%/24% depending on unused basic band
  const cgtTaxable = Math.max(0, gains - R.cgtExempt);
  const basicLeft = Math.max(0, R.basicBand - taxableTotal);
  const atLow = Math.min(cgtTaxable, basicLeft);
  const cgt = atLow * R.cgt[0] + (cgtTaxable - atLow) * R.cgt[1];
  const r = (x) => Math.round(x);
  return {
    year: y, band, personalAllowance: pa,
    other: { taxable: tOther, tax: r(oth.tax) },
    savings: { income: savings, taxable: tSav, startingRate: sStart, psa: sPsa, taxedAmount: tSav - sStart - sPsa, tax: r(sav.tax), parts: sav.parts },
    dividends: { income: dividends, taxable: tDiv, allowance: dAllow, taxedAmount: tDiv - dAllow, tax: r(div.tax), parts: div.parts },
    gains: { net: gains, exempt: Math.min(gains, R.cgtExempt), taxable: cgtTaxable, tax: r(cgt) },
    investmentTax: r(sav.tax + div.tax + cgt),
    rates: R,
  };
}
