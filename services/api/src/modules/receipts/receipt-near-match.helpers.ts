import { KEY_FROM, KEY_TO } from './receipt-match-key.helpers.js';

/**
 * Near match for a receipt line that the exact lookups (SKU, rawString,
 * script-blind key) missed: the chain's receipt text and its price-list
 * text name the same product with a small wording change ("КРОФНИ СО ШЕЌЕР
 * 50гр СТОКСОН" on a Spar receipt, "KROFNA SO ШEKER 50gr STOKSON" in its
 * price list). Words are compared by their first STEM letters both ways
 * (every word on each side must find one on the other), numbers must be
 * the same set, words of 1-2 letters are ignored. The caller accepts it
 * only when exactly one listing passes.
 */
const STEM = 5;
const TABLE = new Map(Array.from(KEY_FROM).map((ch, i) => [ch, KEY_TO[i]]));

export interface INearMatchTokens {
  stems: Set<string>;
  numbers: Set<string>;
}

export function nearMatchTokens(text: string): INearMatchTokens {
  const latin = Array.from(text.toLowerCase(), (ch) => TABLE.get(ch) ?? ch).join('');
  // split letters from digits too: "50гр" -> "50", "gr"; "1.35л" -> "1", "35", "l"
  const parts = latin.match(/[a-z]+|\d+/g) ?? [];
  const stems = new Set<string>();
  const numbers = new Set<string>();
  for (const p of parts) {
    if (/^\d+$/.test(p)) {
      numbers.add(String(Number(p)));
    } else if (p.length > 2) {
      stems.add(p.slice(0, STEM));
    }
  }
  return { stems, numbers };
}

/** the stem the SQL shortlist filters on: the longest word's stem */
export function shortlistStem(tokens: INearMatchTokens): string | undefined {
  return [...tokens.stems].sort((a, b) => b.length - a.length)[0];
}

export function isNearMatch(receipt: INearMatchTokens, listing: INearMatchTokens): boolean {
  if (receipt.stems.size === 0) {
    return false;
  }
  if (receipt.numbers.size !== listing.numbers.size || [...receipt.numbers].some((n) => !listing.numbers.has(n))) {
    return false;
  }
  return [...receipt.stems].every((s) => listing.stems.has(s)) && [...listing.stems].every((s) => receipt.stems.has(s));
}

/**
 * Receipt line longer than the listing: KAM's register adds a size or a word
 * that its price list leaves out ("ТУНА ВО МАСЛИНОВО МАСЛО РИО МАРЕ 2*80ГР"
 * vs "ТУНА ВО МАСЛИНОВО МАСЛО РИО МАРЕ"; "... ОБЕСКОСТЕНА ФИЛЕТА" vs
 * "... ОБЕСКОСТЕНА"). Every word and number of the listing must be on the
 * receipt, the listing needs CONTAINED_MIN_WORDS words of its own (so a
 * short generic listing can't swallow longer lines), and the receipt may add
 * at most CONTAINED_MAX_EXTRA_WORDS words. Numbers the receipt adds are
 * allowed (sizes, pack counts), but a number the listing has must match:
 * a different size never passes. Weak on its own, so the caller also
 * requires the archived price to equal the receipt's.
 */
export const CONTAINED_MIN_WORDS = 3;
export const CONTAINED_MAX_EXTRA_WORDS = 2;

export function isContainedMatch(receipt: INearMatchTokens, listing: INearMatchTokens): boolean {
  if (listing.stems.size < CONTAINED_MIN_WORDS) {
    return false;
  }
  if ([...listing.numbers].some((n) => !receipt.numbers.has(n))) {
    return false;
  }
  if (![...listing.stems].every((s) => receipt.stems.has(s))) {
    return false;
  }
  return receipt.stems.size - listing.stems.size <= CONTAINED_MAX_EXTRA_WORDS;
}
