import { LINE_QTY_MAX, LINE_QTY_MIN } from '@smetka/validation';

// A shopping list line's quantity: whole pieces, or kilograms for a product
// sold by weight (loose fruit, counter cheese), whose price is per kg. Both
// apps count, step and print it from here.

type TQtyLine = { qty: number; byWeight?: boolean };

/** to the gram, without 0.1 + 0.2's tail */
export const roundQty = (qty: number): number => Math.round(qty * 1000) / 1000;

/** kept within a line's limits; grams survive, garbage is 1 */
export const clampQty = (qty: number): number =>
  Number.isFinite(qty) ? Math.min(LINE_QTY_MAX, Math.max(LINE_QTY_MIN, roundQty(qty))) : 1;

/** counted in kilograms: the product is sold by weight, or the quantity can
 *  only be a weight (its flag isn't known on this device yet) */
export const isWeighed = ({ qty, byWeight }: TQtyLine): boolean => byWeight === true || !Number.isInteger(qty);

/** the weight picker's quick picks, kg */
export const WEIGHT_PRESETS = [0.2, 0.3, 0.5, 1, 2] as const;

/** the next quantity after − or +: a piece; for a weight 100 g below 1 kg and
 *  500 g above, landing on round steps. 0 = off the list. */
export const stepQty = (line: TQtyLine, direction: 1 | -1): number => {
  if (!isWeighed(line)) return Math.min(LINE_QTY_MAX, Math.max(0, line.qty + direction));
  const grams = Math.round(line.qty * 1000);
  const step = direction === 1 ? (grams < 1000 ? 100 : 500) : grams <= 1000 ? 100 : 500;
  const next = direction === 1 ? (Math.floor(grams / step) + 1) * step : (Math.ceil(grams / step) - 1) * step;
  return Math.min(LINE_QTY_MAX, Math.max(0, next / 1000));
};

/** grams typed by hand ("350") as kilograms; undefined when out of range */
export const gramsToQty = (text: string): number | undefined => {
  const digits = text.trim();
  if (!/^\d+$/.test(digits)) return undefined;
  const qty = Number(digits) / 1000;
  return qty >= LINE_QTY_MIN && qty <= LINE_QTY_MAX ? qty : undefined;
};

/** the unit a typed weight is in */
export const gramUnit = (locale = 'mk'): string => (locale === 'mk' ? 'г' : 'g');

/** the unit weighed goods are priced by */
export const kgUnit = (locale = 'mk'): string => (locale === 'mk' ? 'кг' : 'kg');

/** 0.3 -> "300 g", 1.5 -> "1.5 kg"; "300 г", "1,5 кг" in Macedonian. By hand:
 *  Intl prints mk differently in Node and the browser */
export const formatWeight = (kg: number, locale = 'mk'): string => {
  if (kg < 1) return `${Math.round(kg * 1000)} ${gramUnit(locale)}`;
  const amount = String(roundQty(kg));
  return `${locale === 'en' ? amount : amount.replace('.', ',')} ${kgUnit(locale)}`;
};

/** "2 ×" for pieces, "300 g" for a weight; undefined for a single piece */
export const quantityLabel = (line: TQtyLine, locale = 'mk'): string | undefined =>
  isWeighed(line) ? formatWeight(line.qty, locale) : line.qty > 1 ? `${line.qty} ×` : undefined;

/** lines with `byWeight` from today's products: one just added, or a guest's,
 *  hasn't been through the server, which sets it on saved lists. The same
 *  array when nothing changes */
export const withByWeight = <T extends { id: string; byWeight?: boolean }>(
  lines: T[],
  products: readonly { goldProductId: string; byWeight?: boolean }[] | undefined,
): T[] => {
  const weighed = new Set((products ?? []).filter((p) => p.byWeight).map((p) => p.goldProductId));
  return lines.some((l) => !l.byWeight && weighed.has(l.id))
    ? lines.map((l) => (!l.byWeight && weighed.has(l.id) ? { ...l, byWeight: true } : l))
    : lines;
};
