import type { ISizeChoice } from './size-review-card.types';

const trim = (n: number): string => String(Math.round(n * 1000) / 1000);

/** A size the way gold names write it: "24x18г", "1.4кг", "750мл", "10ком". */
export const formatSize = ({ value, unit, packageSize }: ISizeChoice): string => {
  const amount =
    unit === 'count'
      ? `${trim(value)}ком`
      : value >= 1000 && value % 100 === 0
        ? `${trim(value / 1000)}${unit === 'g' ? 'кг' : 'л'}`
        : `${trim(value)}${unit === 'g' ? 'г' : 'мл'}`;
  return packageSize > 1 ? `${packageSize}x${amount}` : amount;
};

/** "ден/кг", "ден/л", "ден/ком" for a price per unit. */
export const perUnitLabel = (unit: string): string =>
  unit === 'g' ? 'ден/кг' : unit === 'ml' ? 'ден/л' : 'ден/ком';

// the last size in a name (same pattern as services/ingest/flag_gold_sizes.py),
// and pack notes like "24/1" or "1/10"
const SIZE_RE =
  /(^|[^\p{L}\p{N}.,/])((?:\d{1,3}\s?[xхXХ*]\s?)?\d+(?:[.,]\d+)?\s?(?:кг|kg|гр|gr|г|g|мл|ml|л|l|ком))(?![\p{L}\p{N}])/giu;
const NOTE_RE = /(^|[^\p{L}\p{N}.,/])(?:\d{1,3}\s?\/\s?1|1\s?\/\s?\d{1,3})(?![\p{L}\p{N}])/gu;

const UNIT_FACTORS: Record<string, [string, number]> = {
  г: ['g', 1], гр: ['g', 1], g: ['g', 1], gr: ['g', 1], кг: ['g', 1000], kg: ['g', 1000],
  мл: ['ml', 1], ml: ['ml', 1], л: ['ml', 1000], l: ['ml', 1000], ком: ['count', 1],
};

/** A name size token as (amount in g/ml/pieces, unit), or undefined for a pack ("24x18г"). */
const readToken = (token: string): [number, string] | undefined => {
  const m = /^(\d+(?:[.,]\d+)?)\s?(\p{L}+)$/u.exec(token);
  const factor = m && UNIT_FACTORS[m[2].toLowerCase()];
  return factor ? [Number(m[1].replace(',', '.')) * factor[1], factor[0]] : undefined;
};

/** The gold name with its size replaced by `choice` (and pack notes
 *  dropped); the size is appended when the name states none. A bonus pack's
 *  "500мл + 250мл" is one size, its total (as flag_gold_sizes.name_size):
 *  kept when `choice` is that total, replaced as a whole otherwise. */
export const nameWithSize = (name: string, choice: ISizeChoice): string => {
  const size = formatSize(choice);
  const withoutNotes = name.replace(NOTE_RE, '$1').replace(/\s{2,}/g, ' ').trim();
  const matches = [...withoutNotes.matchAll(SIZE_RE)];
  const last = matches.at(-1);
  if (!last || last.index === undefined) return `${withoutNotes} ${size}`;
  let start = last.index + last[1].length;
  const end = start + last[2].length;
  const prev = matches.at(-2);
  if (prev?.index !== undefined) {
    const prevStart = prev.index + prev[1].length;
    const a = readToken(prev[2]);
    const b = readToken(last[2]);
    const joined = /^\s*\+\s*$/.test(withoutNotes.slice(prevStart + prev[2].length, start));
    if (joined && a && b && a[1] === b[1] && b[0] > 0 && b[0] <= a[0]) {
      const total = a[0] + b[0];
      if (choice.packageSize <= 1 && choice.unit === a[1] && Math.abs(choice.value - total) < 0.01 * total) {
        return withoutNotes;
      }
      start = prevStart;
    }
  }
  return `${withoutNotes.slice(0, start)}${size}${withoutNotes.slice(end)}`.trim();
};
