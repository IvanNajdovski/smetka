/**
 * ML Kit text recognition -> one string per printed receipt row.
 *
 * ML Kit groups text into blocks by layout, not by printed row. A receipt
 * item row like `J6301170        1 x 79,00` has a wide gap in the middle, so
 * the SKU and the `qty x price` part usually come back as separate blocks.
 * The server parser (services/api receipt-parser.helpers.ts) needs each
 * printed row as a single line, in top-to-bottom order. This rebuilds rows
 * from each recognized line's bounding box: lines whose vertical centers
 * are close are one row, joined left to right.
 *
 * Assumes a roughly upright photo. A strongly rotated or curled receipt
 * will merge or split rows wrongly; unverified on real photos.
 */

export interface IOcrFrame {
  left: number;
  top: number;
  right: number;
  bottom: number;
}

export interface IOcrLine {
  text: string;
  frame: IOcrFrame;
}

/** The subset of ML Kit's recognizeText() result this module reads. */
export interface IOcrResult {
  blocks: { lines: IOcrLine[] }[];
}

// two lines are on the same row when their vertical centers are closer
// than this fraction of the shorter line's height
const SAME_ROW_TOLERANCE = 0.5;

// receipt columns are separated by runs of spaces; keep a visible gap so the
// server's whitespace-based regexes still see two fields
const COLUMN_SEPARATOR = '   ';

const centerY = (frame: IOcrFrame) => (frame.top + frame.bottom) / 2;
const height = (frame: IOcrFrame) => Math.max(frame.bottom - frame.top, 1);

export const flattenOcrLines = (result: IOcrResult): IOcrLine[] =>
  result.blocks.flatMap((block) => block.lines);

export const groupOcrLinesIntoRows = (lines: IOcrLine[]): string[] => {
  const sorted = lines
    .filter((line) => line.text.trim().length > 0)
    .sort((a, b) => centerY(a.frame) - centerY(b.frame));

  const rows: IOcrLine[][] = [];
  for (const line of sorted) {
    const row = rows.at(-1);
    if (row) {
      const rowCenter = row.reduce((sum, l) => sum + centerY(l.frame), 0) / row.length;
      const rowHeight = Math.min(...row.map((l) => height(l.frame)));
      const tolerance = SAME_ROW_TOLERANCE * Math.min(rowHeight, height(line.frame));
      if (Math.abs(centerY(line.frame) - rowCenter) <= tolerance) {
        row.push(line);
        continue;
      }
    }
    rows.push([line]);
  }

  return rows.map((row) =>
    row
      .sort((a, b) => a.frame.left - b.frame.left)
      .map((l) => l.text.trim())
      .join(COLUMN_SEPARATOR),
  );
};

export const ocrResultToRows = (result: IOcrResult): string[] =>
  groupOcrLinesIntoRows(flattenOcrLines(result));

// "79,00", also with the gap or the dot ML Kit can read for the comma; not a date's or a phone's digits
const PRICE_RE = /(?<![\d.,-])\d{1,3}(?:[.\s]?\d{3})*\s?[.,]\s?\d{2}(?![\d.,-])/g;

// one item alone prints three: its unit price, its line total and the receipt's total
const MIN_RECEIPT_PRICES = 3;
// a further photo of a long receipt can hold only its last lines
const MIN_NEXT_PHOTO_PRICES = 1;

/**
 * Whether the photo's text can be a receipt: enough prices in it. Lenient on
 * purpose (no word is required: ML Kit garbles Cyrillic), so it stops a photo
 * of a shelf or a table, not every other printed page.
 */
export const looksLikeReceipt = (rows: string[], isNextPhoto = false): boolean =>
  rows.reduce((count, row) => count + (row.match(PRICE_RE)?.length ?? 0), 0) >=
  (isNextPhoto ? MIN_NEXT_PHOTO_PRICES : MIN_RECEIPT_PRICES);
