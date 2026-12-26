import { normalizeMarkerText } from './receipt-parser.helpers.js';

/**
 * The chain a receipt's header names, for a receipt whose tax number we don't
 * know or couldn't read. `sure` names belong to one chain only; the others
 * are ordinary words or short ones (a café can be called "Виола" or "Амаро"),
 * so the caller also checks that the chain sells something on the receipt.
 */

interface IChainName {
  slug: string;
  sure?: RegExp;
  likely?: RegExp;
}

// a whole word: \b doesn't know Cyrillic letters
const word = (pattern: string) => new RegExp(`(?<![\\p{L}\\d])(?:${pattern})(?![\\p{L}])`, 'u');

const CHAIN_NAMES: IChainName[] = [
  { slug: 'kipper', sure: word('КИПП?ЕР|KIPP?ER') },
  // "Жито" alone is also the bakeries Жито Лукс and Жито Вардар
  { slug: 'zito', sure: word('ЖИТО\\s*МАРКЕТИ?|ZITO\\s*MARKETI?') },
  { slug: 'zurmarket', sure: word('ЗУР\\s*МАРКЕТИ?|ZUR\\s*MARKET') },
  { slug: 'dim', likely: word('ДИМ|DIM') },
  { slug: 'viola', likely: word('ВИОЛА|VIOLA') },
  { slug: 'amaro', likely: word('АМАРО|AMARO') },
  { slug: 'montenegro', likely: word('МОНТЕНЕГРО|MONTENEGRO') },
  { slug: 'atanasovski', likely: word('КОМПАНИЈА\\s*АТАНАСОВСКИ') },
  { slug: 'eurofarm', sure: word('ЕУРОФАРМ|EUROFARM') },
  { slug: 'zegin', sure: word('ЗЕГИН|ZEGIN|МОЈА\\s*АПТЕКА') },
  { slug: 'stokomak', sure: word('СТОКОМАК|STOKOMAK') },
  { slug: 'tinex', sure: word('ТИНЕКС|TINEX') },
  { slug: 'ramstore', sure: word('РАМСТОР|RAMSTORE') },
  { slug: 'kam', sure: word('КАМ\\s*МАРКЕТ|КАМ\\s*ДОО') },
  { slug: 'dm_mk', sure: word('ДМ\\s*ДРОГЕРИЕ') },
  { slug: 'vero', sure: word('ВЕРОПУЛОС|(?:СУПЕР|ХИПЕР)\\s*МАРКЕТ\\s*ВЕРО') },
  { slug: 'spar', likely: word('СПАР|SPAR') },
];

const PRICE_RE = /\d[.,]\d{2}(?!\d)/;
const SHOP_LINES = 6;

/**
 * The lines naming the company and the shop. A header whose end wasn't read
 * runs on into the items, whose names must not be taken for a shop's: it
 * stops at the first price.
 */
export function shopLines(headerLines: string[]): string[] {
  const price = headerLines.findIndex((line) => PRICE_RE.test(line));
  return headerLines.slice(0, price === -1 ? SHOP_LINES : Math.min(price, SHOP_LINES));
}

export interface IChainByName {
  slug: string;
  /** False: check the receipt's items against the chain's listings first. */
  sure: boolean;
}

/** The one chain the header names, or undefined when it names none or several. */
export function chainByPrintedName(headerLines: string[]): IChainByName | undefined {
  const raw = headerLines.map((line) => line.toUpperCase());
  // OCR mixes the alphabets ("KИПEР"); names printed in Latin match as they are
  const texts = [...raw, ...raw.map(normalizeMarkerText)];
  const named = (re?: RegExp) => !!re && texts.some((text) => re.test(text));
  const hits = CHAIN_NAMES.filter((c) => named(c.sure) || named(c.likely));
  if (hits.length !== 1) return undefined;
  return { slug: hits[0].slug, sure: named(hits[0].sure) };
}
