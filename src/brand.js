export const BRAND = { name: "Mark's Finance System", short: "Mark's Finance" };

// The MF seal: a monogram inside a brass double ring, like an engraved stamp.
export function seal(size = '') {
  return `<span class="seal ${size}" role="img" aria-label="${BRAND.name}"><span>M<i>F</i></span></span>`;
}
