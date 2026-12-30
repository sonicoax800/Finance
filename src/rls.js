// Pensions UK Retirement Living Standards: yearly spending after tax for a minimum, moderate and comfortable
// retirement, for one and two-person households. They assume no rent or mortgage to pay.
// Source: Pensions UK, Retirement Living Standards 2026 (worked out by Loughborough University). Update each year.
export const RLS = {
  year: 2026,
  one: { minimum: 1390000, moderate: 3270000, comfortable: 4540000 },
  two: { minimum: 2250000, moderate: 4540000, comfortable: 6270000 },
};
export const RLS_NAMES = { minimum: 'Minimum', moderate: 'Moderate', comfortable: 'Comfortable' };
// where a yearly amount sits: below minimum, between two standards (and how far), or above comfortable
export function rlsPlace(yearly, who = 'two') {
  const S = RLS[who], keys = ['minimum', 'moderate', 'comfortable'];
  if (yearly < S.minimum) return { below: 'minimum', text: 'below the minimum' };
  if (yearly >= S.comfortable) return { above: 'comfortable', text: 'above comfortable' };
  for (let i = 0; i < 2; i++) {
    const lo = S[keys[i]], hi = S[keys[i + 1]];
    if (yearly < hi) {
      const f = (yearly - lo) / (hi - lo);
      return { lo: keys[i], hi: keys[i + 1], f, text: `between ${keys[i]} and ${keys[i + 1]}${f < 0.2 ? ', just over ' + keys[i] : f > 0.8 ? ', nearly ' + keys[i + 1] : f > 0.4 && f < 0.6 ? ', about halfway' : f < 0.5 ? ', nearer ' + keys[i] : ', nearer ' + keys[i + 1]}` };
    }
  }
  return { text: '' };
}
