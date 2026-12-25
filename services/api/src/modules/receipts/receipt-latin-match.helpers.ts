import { KEY_FROM, KEY_TO } from './receipt-match-key.helpers.js';

/**
 * Latin names a register prints letter by letter in Cyrillic: Zegin's price
 * list has "SLEEPY AQUA CARE BABY WET WIPES", its receipt "ПАК-СЛЕЕПИ АЦУА
 * ЦАРЕ БАБИ" (Q and C are Ц, Y is И, W is В), cut short and with the unit in
 * front (ПАК- pack, КЕС- sachet). Both sides are folded to one spelling; the
 * folds differ from receiptMatchKey's, where w, q and x are Spar's keyboard
 * stand-ins for Cyrillic letters. The lists run in Postgres (translate())
 * too: keep them the same length.
 */
const LATIN = /[a-z]/;
const cyrillic = Array.from(KEY_FROM).filter((ch) => !LATIN.test(ch));
export const LATIN_NAME_FROM = [...cyrillic, ...'qwyx'].join('');
export const LATIN_NAME_TO = [...cyrillic.map((ch) => KEY_TO[Array.from(KEY_FROM).indexOf(ch)]), ...'cvik'].join('');

const TABLE = new Map(Array.from(LATIN_NAME_FROM).map((ch, i) => [ch, LATIN_NAME_TO[i]]));
// three letters and a hyphen, stuck to the name
const UNIT_PREFIX_RE = /^\s*\p{L}{3}-(?=\p{L})/u;

/** the printed name without its unit prefix, in the one spelling (words kept apart) */
export const latinNameText = (text: string): string =>
  Array.from(text.replace(UNIT_PREFIX_RE, '').toLowerCase(), (ch) => TABLE.get(ch) ?? ch).join('');

/** latinNameText as one key, to compare with a listing's start */
export const latinNameKey = (text: string): string => latinNameText(text).replace(/[^a-z0-9]/g, '');

/** a pharmacy sells single sachets and tablets: fewer than this is too close to a discount to tell apart */
export const PACK_UNITS_MIN = 5;
export const PACK_UNITS_MAX = 100;

/**
 * How many units the pack has when `unitPrice` is one of them: "2 x 30,37" of
 * a 911 den box of 30, "2 x 49,00" of a 392 den box of 8. The pack's price
 * shared out must give the printed price to the cent. Only for a listing the
 * name already found: a low price fits some count by chance.
 */
export const packUnitsOf = (unitPrice: number, packPrice: number): number | undefined => {
  if (unitPrice <= 0) return undefined;
  const units = Math.round(packPrice / unitPrice);
  if (units < PACK_UNITS_MIN || units > PACK_UNITS_MAX) return undefined;
  return Math.round((packPrice / units) * 100) === Math.round(unitPrice * 100) ? units : undefined;
};
