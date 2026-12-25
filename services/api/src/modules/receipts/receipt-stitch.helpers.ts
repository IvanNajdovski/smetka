import { normalizeMarkerText, parseReceiptBody } from './receipt-parser.helpers.js';

/**
 * A long receipt photographed in parts, top to bottom, back into one list of
 * printed lines. Neighbouring photos overlap, so the same printed lines are
 * on both; but a receipt can also really list one product twice, so repeated
 * lines alone prove nothing. Each seam is aligned (the end of what we have
 * against the start of the next photo), several ways of joining are kept, and
 * the receipt's own total picks: the best aligned one whose items add up,
 * else the best aligned one (the user then sees the gap, as for one photo).
 */

type TParsedBody = ReturnType<typeof parseReceiptBody>;

interface IJoin {
  lines: string[];
  score: number;
}

const MATCH_SCORE = 2;
const MISMATCH_SCORE = -2;
// a row split in two on one photo and not on the other, or a cropped one
const GAP_SCORE = -1;
// rows at a photo's cut edge can be half a line: the other photo has them whole
const MAX_CROPPED_ROWS = 2;
const JOINS_PER_SEAM = 5;
const MAX_JOINS = 40;
const MIN_LETTER_SIMILARITY = 0.7;

const editDistance = (a: string, b: string): number => {
  let previous = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i += 1) {
    const current = [i];
    for (let j = 1; j <= b.length; j += 1) {
      current[j] = Math.min(previous[j] + 1, current[j - 1] + 1, previous[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    }
    previous = current;
  }
  return previous[b.length];
};

interface IRowKey {
  letters: string;
  digits: string;
}

// the slashed zero is read as 8 or 6 on one photo and 0 on the other
const rowKey = (line: string): IRowKey => {
  const text = normalizeMarkerText(line);
  return { letters: text.replace(/[^\p{L}]/gu, ''), digits: text.replace(/\D/g, '').replace(/[86]/g, '0') };
};

/** One printed row read twice. The digits decide between look-alikes: two weighings of one cheese are two rows. */
const isSameRow = (a: IRowKey, b: IRowKey): boolean => {
  if (!a.letters && !a.digits) return false;
  if (Math.abs(a.digits.length - b.digits.length) > 1) return false;
  if (editDistance(a.digits, b.digits) > (Math.min(a.digits.length, b.digits.length) >= 6 ? 1 : 0)) return false;
  const longest = Math.max(a.letters.length, b.letters.length);
  return longest === 0 || 1 - editDistance(a.letters, b.letters) / longest >= MIN_LETTER_SIMILARITY;
};

/** The likely ways to continue `above` with the next photo's rows, best first; always including "no overlap". */
const joinsAt = (above: string[], next: string[], sameRow: (a: string, b: string) => boolean): IJoin[] => {
  // scores[j]: the best alignment of next's first j rows with rows ending at the current one of `above`
  let scores = Array.from({ length: next.length + 1 }, (_, j) => j * GAP_SCORE);
  const joins: IJoin[] = [{ lines: [...above, ...next], score: 0 }];
  for (const [i, row] of above.entries()) {
    const current = [0]; // the overlap may start at any row of `above`
    for (let j = 1; j <= next.length; j += 1) {
      const pair = sameRow(row, next[j - 1]) ? MATCH_SCORE : MISMATCH_SCORE;
      current[j] = Math.max(scores[j - 1] + pair, scores[j] + GAP_SCORE, current[j - 1] + GAP_SCORE);
    }
    scores = current;
    const cropped = above.length - 1 - i;
    if (cropped > MAX_CROPPED_ROWS) continue;
    for (let j = 1; j <= next.length; j += 1) {
      const score = scores[j] + cropped * GAP_SCORE;
      if (score > 0) joins.push({ lines: [...above.slice(0, i + 1), ...next.slice(j)], score });
    }
  }
  const [none, ...overlaps] = joins;
  return [...overlaps.sort((a, b) => b.score - a.score).slice(0, JOINS_PER_SEAM), none];
};

/** The photos' rows as one receipt; `addsUp` says whether a parse matches its printed total. */
export const stitchReceiptPages = (
  pages: string[][],
  addsUp: (body: TParsedBody) => boolean,
): { lines: string[]; body: TParsedBody } => {
  const [first = [], ...rest] = pages;
  // the joins kept share most rows: each pair is compared once
  const compared = new Map<string, boolean>();
  const sameRow = (a: string, b: string): boolean => {
    const pair = `${a}\n${b}`;
    const known = compared.get(pair) ?? isSameRow(rowKey(a), rowKey(b));
    compared.set(pair, known);
    return known;
  };
  let joins: IJoin[] = [{ lines: first, score: 0 }];
  for (const page of rest) {
    joins = joins
      .flatMap((join) => joinsAt(join.lines, page, sameRow).map((next) => ({ ...next, score: join.score + next.score })))
      .sort((a, b) => b.score - a.score)
      .slice(0, MAX_JOINS);
  }
  let best: { lines: string[]; body: TParsedBody } | undefined;
  for (const { lines } of joins) {
    const body = parseReceiptBody(lines);
    if (addsUp(body)) return { lines, body };
    best ??= { lines, body };
  }
  return best!;
};
