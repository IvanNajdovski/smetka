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

/** The gold name with its size replaced by `choice` (and pack notes
 *  dropped); the size is appended when the name states none. */
export const nameWithSize = (name: string, choice: ISizeChoice): string => {
  const size = formatSize(choice);
  const withoutNotes = name.replace(NOTE_RE, '$1').replace(/\s{2,}/g, ' ').trim();
  const matches = [...withoutNotes.matchAll(SIZE_RE)];
  const last = matches.at(-1);
  if (!last || last.index === undefined) return `${withoutNotes} ${size}`;
  const start = last.index + last[1].length;
  return `${withoutNotes.slice(0, start)}${size}${withoutNotes.slice(start + last[2].length)}`.trim();
};
