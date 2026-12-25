import { describe, expect, it } from 'vitest';

import { groupOcrLinesIntoRows, looksLikeReceipt, ocrResultToRows } from './ocr-lines.helpers';
import type { IOcrLine } from './ocr-lines.helpers';

const line = (text: string, left: number, top: number, right = left + 100, bottom = top + 20): IOcrLine => ({
  text,
  frame: { left, top, right, bottom },
});

describe('groupOcrLinesIntoRows', () => {
  it('joins the two columns of an item row and keeps rows in top-to-bottom order', () => {
    const rows = groupOcrLinesIntoRows([
      // out of order on purpose: ML Kit returns blocks, not rows
      line('79,00 A', 400, 132),
      line('1 x 79,00', 400, 100),
      line('J6301170', 10, 101),
      line('SAPUN ZA PRAVEWE BAL', 10, 130, 300),
    ]);
    expect(rows).toEqual(['J6301170   1 x 79,00', 'SAPUN ZA PRAVEWE BAL   79,00 A']);
  });

  it('keeps rows whose boxes only touch apart', () => {
    const rows = groupOcrLinesIntoRows([line('first', 10, 0), line('second', 10, 20)]);
    expect(rows).toEqual(['first', 'second']);
  });

  it('tolerates a small vertical offset within a row', () => {
    const rows = groupOcrLinesIntoRows([line('ВКУПЕН ПРОМЕТ', 10, 300), line('79,00', 400, 306)]);
    expect(rows).toEqual(['ВКУПЕН ПРОМЕТ   79,00']);
  });

  it('drops blank lines', () => {
    expect(groupOcrLinesIntoRows([line('  ', 0, 0), line('x', 0, 50)])).toEqual(['x']);
  });
});

describe('ocrResultToRows', () => {
  it('flattens blocks before grouping', () => {
    const rows = ocrResultToRows({
      blocks: [{ lines: [line('1 x 79,00', 400, 100)] }, { lines: [line('J6301170', 10, 100)] }],
    });
    expect(rows).toEqual(['J6301170   1 x 79,00']);
  });
});

describe('looksLikeReceipt', () => {
  it.each([
    ['a receipt with one item', ['J6301170   1 x 79,00', 'SAPUN ZA PRAVEWE BAL   79,00 A', 'BKYNEH NPOMET   79,00'], true],
    ['commas read as dots, thousands, a gap', ['2 x 1.250,00', '2.500.00', '49, 00 B'], true],
    ['a shelf label with one price', ['MLEKO 1L', '69,00'], false],
    ['a date, a phone and a time', ['24-12-2026 18:05:11', '02/3123.45.67', '070-123,45'], false],
    ['ordinary text', ['Hello', 'nothing printed here'], false],
  ])('%s', (_label, rows, expected) => {
    expect(looksLikeReceipt(rows)).toBe(expected);
  });

  it('takes the last lines of a long receipt as a further photo', () => {
    expect(looksLikeReceipt(['BKYNEH NPOMET   79,00'], true)).toBe(true);
    expect(looksLikeReceipt(['nothing printed here'], true)).toBe(false);
  });
});
