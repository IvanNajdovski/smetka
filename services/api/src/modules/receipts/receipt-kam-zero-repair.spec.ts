import { describe, expect, it } from 'vitest';

import { parseReceiptBody } from './receipt-parser.helpers.js';

// The website's Tesseract on a photo of a KAM receipt (2026-11-27, 1077,00):
// every slashed zero in "175,00", "149,00", "29,00" and the total came back
// as 8 or 6, and the date as "77. 11- 7006". The receipt's own sums say which.
const KAM_2026_11_27 = [
      'фискална CMETKA',
      'нова?',
      'КАМ ДОО ИЛИНДЕН',
      '3) БР 39',
      'KAM MAPKET bP.24 КИСЕЛА ВОДА',
      'ХРИСТО TATAPYEB 47 В-СКОПЈЕ',
      'ДАН.БРОЈ: 4838999361839',
      'ДДВ БРОЈ: MK4438805100312',
      'РИБА ПАСТРМКА 0,62 x 429,06',
      'BEAMA CBEKO ЧИСТЕНА 265,98 b',
      'РИБА ПАСТРИКА 0,855 x 429,00',
      'БЕЛЛА СВЕНО ЧИСТЕНА 366,88 Б',
      'КАФЕ ГРАНД FOAL 209 Г 175,88 A',
      'TOAA.XAPT ЗСЛ',
      '10/1ЈАБОЛ.ФОРХИДЕА РОЛЕТИ 149,88 A',
      'ОЦЕТ ЈАБОЛКОВ ЛЕ БОН1 fi 29,88 b',
      '1,86 x 49,00',
      'КОМПИР fAKYBAH 91,14 Б',
      'IPOMET ОД НАКЕДОН (СКИ ПР, 836, 78',
      'ВИЧПНО ДДВ A=18, 00% 26,69',
      'BAYIIHO ДДВ b= 5, 80% 21,5',
      'ВКУПНО ДДВ B-10,00% 0,00',
      'ВКУПНО ДДВ Г- 0,00“ 0,00',
      'ВКУПНО ДДВ 58,20',
      'ВКУПЕН ПРОНЕТ 1677,08 |',
      'ВКУПНО ДДВ 85,27 |',
      '1',
      'ВКУПНО ДДВ A=18, 60% 49,42',
      'ВИЧПНО ДДВ b= 5,00“ 45,65',
      'ВКУПНО ДДВ B=18, 88% 0,00',
      'ВКУПНО ДДВ T= 0,00“ 0,00',
      'oF ee чи зи то На Ко то Во ка ниот та hee Ny a we дното а Ко кна',
      'H243/7- 3409',
      'BO ГОТОВО 1100,00',
      '3A ВРАЌЕЗЕ',
      'ee ee et ee ee we we es',
      'ais 77. 11- 7006 09:46:26',
      '152673 ДАТУН',
];

describe('zero misreads across many lines (website scan, KAM 2026-11-27)', () => {
  const body = parseReceiptBody(KAM_2026_11_27, new Date('2026-12-03T12:00:00Z'));

  it('repairs three lines and the total together', () => {
    expect(body.lines.map((l) => l.lineTotal)).toEqual([265.98, 366.8, 175, 149, 29, 91.14]);
    expect(body.total).toBe(1077);
  });

  it('keeps the weighed lines\' quantities and unit prices', () => {
    expect(body.lines.map((l) => [l.qty, l.unitPrice])).toEqual([
      [0.62, 429],
      [0.855, 429],
      [1, 175],
      [1, 149],
      [1, 29],
      [1.86, 49],
    ]);
  });

  it('reads the date with a 2 printed as 7', () => {
    expect(body.purchasedAt?.toISOString().slice(0, 10)).toBe('2026-11-27');
  });
});
