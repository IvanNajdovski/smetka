import { describe, expect, it } from 'vitest';

import type { parseReceiptBody } from './receipt-parser.helpers.js';
import { stitchReceiptPages } from './receipt-stitch.helpers.js';

const HEADER = ['СПАР М.75 СКОПЈЕ', 'ДДВ БРОЈ: МК4029992100497'];
const MILK = ['24003538   1 x 62,00', 'МЛЕКО АЛПСКО 3.5% 1Л   62,00 Б'];
const ITEMS = [
  ...['16009356   1,356 x 500,00', 'КАШКАВАЛ ЛИВАДА 45%   678,00 Б'],
  ...['16009356   1,282 x 500,00', 'КАШКАВАЛ ЛИВАДА 45%   641,00 Б'],
  ...['25768671   2 x 70,00', 'ШВЕПС ТОНИК ЗЕРО 1Л   140,00 А'],
  ...MILK,
  ...MILK, // really bought twice, scanned one after the other
  ...['26009357   1 x 199,00', 'ВИНО СТОБИ АНТИГОНА   199,00 А'],
  ...['86000156   1 x 38,00', 'ЛЕБ БЕЛ СЕЧЕН 500Г   38,00 Б'],
];
const FOOTER = ['ВКУПЕН ПРОМЕТ   1820,00', '0041528   ДАТУМ 15-11-2026 19:05:30'];
const RECEIPT = [...HEADER, ...ITEMS, ...FOOTER];
const TOTALS = [678, 641, 140, 62, 62, 199, 38];

const addsUp = (body: ReturnType<typeof parseReceiptBody>) =>
  body.total !== undefined && Math.abs(body.lines.reduce((all, l) => all + l.lineTotal, 0) - body.total) <= 0.5;
const totalsOf = (pages: string[][]) => stitchReceiptPages(pages, addsUp).body.lines.map((l) => l.lineTotal);

describe('stitchReceiptPages', () => {
  it('leaves one photo as it is', () => {
    expect(stitchReceiptPages([RECEIPT], addsUp).lines).toEqual(RECEIPT);
  });

  it.each([0, 1, 2, 3, 4, 6])('gives every product once wherever it is cut, %i rows on both photos', (overlap) => {
    for (let cut = HEADER.length; cut < RECEIPT.length - FOOTER.length; cut += 1) {
      expect(totalsOf([RECEIPT.slice(0, cut + overlap), RECEIPT.slice(cut)]), `cut at row ${cut}`).toEqual(TOTALS);
    }
  });

  it('keeps a product bought twice when the cut is between the two', () => {
    const cut = RECEIPT.indexOf(MILK[1]) + 1;
    expect(totalsOf([RECEIPT.slice(0, cut), RECEIPT.slice(cut)])).toEqual(TOTALS);
    expect(totalsOf([RECEIPT.slice(0, cut), RECEIPT.slice(cut - 2)])).toEqual(TOTALS);
  });

  it('joins three photos', () => {
    expect(totalsOf([RECEIPT.slice(0, 8), RECEIPT.slice(4, 13), RECEIPT.slice(9)])).toEqual(TOTALS);
  });

  it('matches rows read a little differently, and half rows at the cut', () => {
    const first = RECEIPT.slice(0, 11);
    const second = RECEIPT.slice(5).map((row) => row.replace('ШВЕПС ТОНИК', 'ЦВЕПС TOНИК').replace('70,00', '78,00'));
    first[first.length - 1] = 'МЛЕКО АЛ';
    second[0] = '5%   641,00 Б';
    expect(totalsOf([first, second])).toEqual(TOTALS);
  });

  it('drops the repeated rows even when the total was not read', () => {
    const noTotal = RECEIPT.slice(0, -2);
    expect(totalsOf([noTotal.slice(0, 8), noTotal.slice(4)])).toEqual(TOTALS);
  });
});
