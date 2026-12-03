/**
 * The receipt's "ДАТУМ dd-mm-yyyy hh:mm:ss" row read a second time, digits
 * only. The page read takes the font's 2 for 7 and 8 for 9 ("77. 11- 7006
 * 09:46:26" for 27-11-2026 08:46:26, KAM 2026-11-27); the same strip,
 * enlarged and read with a digits whitelist, comes back right, but which
 * crop reads cleanly varies, so a few bands are read and each field keeps
 * the value most of them agree on.
 */
import type { IOcrBox } from '@/utils/helpers/ocr-rows.helpers';

// the time printed beside the date: one word, "08:46:26"
const TIME_WORD_RE = /\d{1,2}\s?[:.]\s?\d{2}\s?[:.]\s?\d{2}/;
// a digits-only reading of the row: "9152673 27-11-2026 08:46:26"
const DATE_TIME_RE = /(\d{2})\D{1,2}(\d{2})\D{1,2}(\d{4})\D{1,3}(\d{1,2})\D{1,2}(\d{2})\D{1,2}(\d{2})/;

/** Half-heights of the strip around the time word to read (in its heights). */
export const DATE_ROW_BANDS = [0.8, 0.9, 1.0];
/** Each strip is enlarged this many times before it's read. */
export const DATE_ROW_SCALE = 3;
export const DATE_ROW_WHITELIST = '0123456789-:. ';

/** The box of the word that looks like the receipt's time, or undefined. */
export const findTimeWord = (words: { text: string; bbox: IOcrBox }[]): IOcrBox | undefined =>
  words.find((w) => TIME_WORD_RE.test(w.text))?.bbox;

/** The strip (top, height) DATE_ROW_BANDS[i] gives around a time word's box. */
export const dateRowBand = (box: IOcrBox, band: number, imageHeight: number): { top: number; height: number } => {
  const center = (box.y0 + box.y1) / 2;
  const half = Math.max(1, box.y1 - box.y0) * band;
  const top = Math.max(0, Math.round(center - half));
  return { top, height: Math.min(imageHeight, Math.round(center + half)) - top };
};

/**
 * The readings combined into one "dd-mm-yyyy hh:mm:ss" line, each field the
 * value at least two readings agree on; null when a field has no majority.
 */
export const voteDateReadings = (readings: string[]): string | null => {
  const parsed = readings
    .map((text) => DATE_TIME_RE.exec(text))
    .filter((m): m is RegExpExecArray => m !== null)
    .map((m) => [m[1], m[2], m[3], m[4].padStart(2, '0'), m[5], m[6]]);
  const fields: string[] = [];
  for (let f = 0; f < 6; f += 1) {
    const counts = new Map<string, number>();
    for (const p of parsed) counts.set(p[f], (counts.get(p[f]) ?? 0) + 1);
    const [value, count] = [...counts.entries()].sort((a, b) => b[1] - a[1])[0] ?? ['', 0];
    if (count < 2) return null;
    fields.push(value);
  }
  const [dd, mm, yyyy, hh, mi, ss] = fields;
  return `ДАТУМ ${dd}-${mm}-${yyyy} ${hh}:${mi}:${ss}`;
};
