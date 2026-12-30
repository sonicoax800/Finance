// How long you might live: a mortality model for the UK, used to plan "for as long as you live".
// Gompertz mortality (the chance of dying rises about 11% with each year of age), set so that life
// expectancy at 65 matches the ONS national life tables for 2022 to 2024 (men 18.7 years, women 21.2),
// with mortality improving 1.2% a year after 2023, in line with recent long-run UK trends.
// A model of the tables, not the tables themselves: a guide, not a forecast.
export const LIFE_SOURCE = 'ONS national life tables 2022 to 2024 (life expectancy at 65: men 18.7 years, women 21.2), modelled, with 1.2% a year improvement';
const B = 0.11, BASE_YEAR = 2023, IMPROVE = 0.012, MAX_AGE = 115;
export const HEALTH = { avg: { name: 'Average for your age', mult: 1 }, good: { name: 'Better than average', mult: 0.7 }, poor: { name: 'Worse than average', mult: 1.6 } };
const E65 = { m: 18.7, f: 21.2 };

// the chance of dying within a year at an age, given the hazard level a
const qOf = (a, age, mult = 1) => 1 - Math.exp(-(a * mult / B) * (Math.exp(B * (age + 1)) - Math.exp(B * age)));
const e65 = (a) => { let S = 1, e = 0; for (let x = 65; x < MAX_AGE; x++) { const q = qOf(a, x); e += S * (1 - q / 2); S *= 1 - q; } return e; };
const A = {};
for (const sex of ['m', 'f']) {
  let lo = 1e-7, hi = 1e-2;
  for (let i = 0; i < 80; i++) { const mid = Math.sqrt(lo * hi); if (e65(mid) > E65[sex]) lo = mid; else hi = mid; }
  A[sex] = Math.sqrt(lo * hi);
}

// one person: { sex: 'm'|'f', dob: 'YYYY-MM-DD', health }
const qx = (p, age, year) => qOf(A[p.sex === 'f' ? 'f' : 'm'], age, (HEALTH[p.health] || HEALTH.avg).mult * Math.pow(1 - IMPROVE, Math.max(0, year - BASE_YEAR)));
const ageNow = (p, today) => Math.floor((Date.parse(today) - Date.parse(p.dob)) / (365.25 * 86400000));

// The chance of being alive at each age from today
export function survival(p, today, toAge = MAX_AGE) {
  const a0 = ageNow(p, today), y0 = +today.slice(0, 4);
  const out = {}; let S = 1;
  for (let x = a0; x <= toAge; x++) { out[x] = S; S *= 1 - qx(p, x, y0 + (x - a0)); }
  return out;
}
export const chanceReach = (p, today, age) => survival(p, today, age)[age] ?? (ageNow(p, today) >= age ? 1 : 0);
// the chance either of two people is alive at their ages, at the same date
export const chanceEither = (p1, p2, today, age1) => {
  const d = ageNow(p2, today) - ageNow(p1, today);
  const s1 = chanceReach(p1, today, age1), s2 = chanceReach(p2, today, age1 + d);
  return 1 - (1 - s1) * (1 - s2);
};
// A sampled age at death, with r a random number from 0 to 1
export function deathAge(p, today, r) {
  const a0 = ageNow(p, today), y0 = +today.slice(0, 4);
  let S = 1;
  for (let x = a0; x < MAX_AGE; x++) { S *= 1 - qx(p, x, y0 + (x - a0)); if (r > S) return x; }
  return MAX_AGE;
}
// The age you have a given chance of living beyond (e.g. 0.25: one in four live longer)
export function ageWithChance(p, today, chance) {
  const s = survival(p, today);
  for (const [x, v] of Object.entries(s)) if (v < chance) return +x;
  return MAX_AGE;
}
export const lifePeople = (L) => {
  const s = L.settings || {}, lf = s.life || {}, c = s.couple || {};
  const me = s.dob ? { sex: lf.sex || 'm', dob: s.dob, health: lf.health || 'avg' } : null;
  const them = c.on && c.dob ? { sex: lf.partnerSex || (lf.sex === 'f' ? 'm' : 'f'), dob: c.dob, health: lf.partnerHealth || 'avg' } : null;
  return { me, them };
};
