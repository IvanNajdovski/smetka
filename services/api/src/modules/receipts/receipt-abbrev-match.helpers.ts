import { KEY_FROM, KEY_TO } from './receipt-match-key.helpers.js';

/**
 * Abbreviated receipt names: dm's register shortens words and drops or adds
 * a few ("БЕБИЛОВЕ ПАУЧ ПРА/БАН/ЈАБ 100Г" for "БЕБИЛОВЕ ПАУЧ ПРАСКА БАНАНА И
 * ЈАБОЛКА 100Г"; "КАШ.КИВИ/БАН/КРУШ.100Г"; "ПРОФИСИМО МИР.КЕСИ ЗА ЃУБРЕ 20П").
 *
 * Receipt words (2+ letters) are walked in order; each one is matched to the
 * next listing word that starts with it. The leftovers are the receipt words
 * no listing word starts with plus the listing words (3+ letters) no receipt
 * word used. A listing passes when at least ABBREV_MIN_MATCHED receipt words
 * matched, the leftovers are at most ABBREV_MAX_LEFTOVER, and both sides have
 * the same numbers (a different size never passes). Weak on its own: the
 * caller keeps listings priced at the receipt's price, then only the ones
 * with the fewest leftovers (another flavour of the same line, ЛУБЕНИЦА for
 * ПРА, scores worse than the right one), and needs them to share one gold
 * product.
 */
export const ABBREV_MIN_MATCHED = 3;
export const ABBREV_MAX_LEFTOVER = 3;

const TABLE = new Map(Array.from(KEY_FROM).map((ch, i) => [ch, KEY_TO[i]]));

export interface IAbbrevTokens {
  words: string[];
  numbers: Set<string>;
}

export function abbrevTokens(text: string): IAbbrevTokens {
  const latin = Array.from(text.toLowerCase(), (ch) => TABLE.get(ch) ?? ch).join('');
  const parts = latin.match(/[a-z]+|\d+/g) ?? [];
  const words: string[] = [];
  const numbers = new Set<string>();
  for (const p of parts) {
    if (/^\d+$/.test(p)) {
      numbers.add(String(Number(p)));
    } else if (p.length >= 2) {
      words.push(p);
    }
  }
  return { words, numbers };
}

/** the word the SQL shortlist filters on: the receipt's first word of 4+ letters (usually the brand) */
export function abbrevShortlistWord(tokens: IAbbrevTokens): string | undefined {
  return tokens.words.find((w) => w.length >= 4);
}

/** leftover words when the listing passes, undefined when it doesn't */
export function abbrevLeftover(receipt: IAbbrevTokens, listing: IAbbrevTokens): number | undefined {
  if (receipt.numbers.size !== listing.numbers.size || [...receipt.numbers].some((n) => !listing.numbers.has(n))) {
    return undefined;
  }
  const used = new Set<number>();
  let next = 0;
  let matched = 0;
  let receiptLeft = 0;
  for (const word of receipt.words) {
    let hit = -1;
    for (let i = next; i < listing.words.length; i++) {
      if (listing.words[i].startsWith(word)) {
        hit = i;
        break;
      }
    }
    if (hit === -1) {
      receiptLeft++;
    } else {
      used.add(hit);
      next = hit + 1;
      matched++;
    }
  }
  const listingLeft = listing.words.filter((w, i) => w.length >= 3 && !used.has(i)).length;
  const leftover = receiptLeft + listingLeft;
  return matched >= ABBREV_MIN_MATCHED && leftover <= ABBREV_MAX_LEFTOVER ? leftover : undefined;
}
