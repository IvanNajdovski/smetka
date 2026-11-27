// A product's size in the page's language: "500 г" / "500 g", "4 × 1,5 л",
// "2 ком" / "2 pcs" / "2 copë". By hand, like price.helpers.ts: Intl's mk/sq
// data differs between Node and the browser.
const UNITS: Record<string, Record<string, string>> = {
  mk: { g: 'г', kg: 'кг', ml: 'мл', l: 'л', count: 'ком', cm: 'см', m: 'м' },
  sq: { g: 'g', kg: 'kg', ml: 'ml', l: 'l', count: 'copë', cm: 'cm', m: 'm' },
  en: { g: 'g', kg: 'kg', ml: 'ml', l: 'l', count: 'pcs', cm: 'cm', m: 'm' },
};

const number = (n: number, locale: string): string => {
  const s = String(Number(n.toFixed(3)));
  return locale === 'en' ? s : s.replace('.', ',');
};

export const formatSize = (
  size: { value: number; unit: string; packageSize: number } | undefined,
  locale = 'mk',
): string | undefined => {
  if (!size || size.value <= 0) return undefined;
  const units = UNITS[locale] ?? UNITS.mk;
  let { value, unit } = size;
  if ((unit === 'g' || unit === 'ml') && value >= 1000) {
    value /= 1000;
    unit = unit === 'g' ? 'kg' : 'l';
  }
  const one = `${number(value, locale)} ${units[unit] ?? unit}`;
  return size.packageSize > 1 ? `${size.packageSize} × ${one}` : one;
};
