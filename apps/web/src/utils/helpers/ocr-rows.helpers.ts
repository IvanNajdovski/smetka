/**
 * Tesseract lines -> one string per printed receipt row, top to bottom.
 * A row like `J6301170        1 x 79,00` can come back as two pieces (the
 * wide gap splits it), and the server's parser needs each printed row as one
 * line. Pieces whose vertical centres are close are one row, joined left to
 * right with a visible gap. Same rule as the phone app's
 * `ocr-lines.helpers.ts`.
 */

export interface IOcrBox {
  x0: number;
  y0: number;
  x1: number;
  y1: number;
}

export interface IOcrPiece {
  text: string;
  bbox: IOcrBox;
}

// same row when the centres are closer than this share of the shorter height
const SAME_ROW_TOLERANCE = 0.5;
// the server's regexes split fields on runs of spaces
const COLUMN_SEPARATOR = '   ';

const centerY = (b: IOcrBox) => (b.y0 + b.y1) / 2;
const height = (b: IOcrBox) => Math.max(b.y1 - b.y0, 1);

export const groupOcrPiecesIntoRows = (pieces: IOcrPiece[]): string[] => {
  const sorted = pieces.filter((p) => p.text.trim()).sort((a, b) => centerY(a.bbox) - centerY(b.bbox));
  const rows: IOcrPiece[][] = [];
  for (const piece of sorted) {
    const row = rows.at(-1);
    if (row) {
      const rowCenter = row.reduce((sum, p) => sum + centerY(p.bbox), 0) / row.length;
      const rowHeight = Math.min(...row.map((p) => height(p.bbox)));
      if (Math.abs(centerY(piece.bbox) - rowCenter) <= SAME_ROW_TOLERANCE * Math.min(rowHeight, height(piece.bbox))) {
        row.push(piece);
        continue;
      }
    }
    rows.push([piece]);
  }
  return rows.map((row) =>
    row
      .sort((a, b) => a.bbox.x0 - b.bbox.x0)
      .map((p) => p.text.trim())
      .join(COLUMN_SEPARATOR),
  );
};
