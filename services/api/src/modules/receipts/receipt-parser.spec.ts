import { describe, expect, it } from 'vitest';

import { VatClassEnum } from '@smetka/shared-types';

import { parseQrPayload, parseReceiptBody } from './receipt-parser.helpers.js';

describe('parseReceiptBody', () => {
  it('parses the documented item-line pair', () => {
    const result = parseReceiptBody([
      'J6301170                 1 x 79,00',
      'SAPUN ZA PRAVEWE BAL        79,00 A',
    ]);
    expect(result.lines).toEqual([
      {
        chainSku: 'J6301170',
        rawString: 'SAPUN ZA PRAVEWE BAL',
        qty: 1,
        unitPrice: 79,
        lineTotal: 79,
        vatClass: VatClassEnum.Standard,
      },
    ]);
  });

  it('extracts the footer total and date', () => {
    const result = parseReceiptBody([
      'J6301170                 1 x 79,00',
      'SAPUN ZA PRAVEWE BAL        79,00 A',
      'ВКУПЕН ПРОМЕТ 79,00',
      'ДАТУМ 28-08-2026 14:35:02',
    ]);
    expect(result.total).toBe(79);
    expect(result.purchasedAt?.toISOString().slice(0, 10)).toBe('2026-08-28');
  });

  it('skips an unrecognized line pair rather than aborting the whole parse', () => {
    const result = parseReceiptBody([
      'not a valid item line at all',
      'J6301170                 1 x 79,00',
      'SAPUN ZA PRAVEWE BAL        79,00 A',
    ]);
    expect(result.lines).toHaveLength(1);
  });
});

describe('parseQrPayload', () => {
  it('extracts device serial and receipt number', () => {
    const payload = 'AC123456789AC123456789AC00042';
    const result = parseQrPayload(Buffer.from(payload, 'latin1'));
    expect(result).toEqual({ deviceSerial: 'AC123456789', receiptNumber: '00042' });
  });

  it('tolerates trailing non-UTF8 bytes after the printable prefix', () => {
    const printable = Buffer.from('AC123456789AC123456789AC00042', 'latin1');
    const withJunk = Buffer.concat([printable, Buffer.from([0xff, 0xfe, 0x00])]);
    const result = parseQrPayload(withJunk);
    expect(result.receiptNumber).toBe('00042');
  });

  it('throws on a payload that does not match the expected shape', () => {
    expect(() => parseQrPayload(Buffer.from('not a receipt', 'latin1'))).toThrow();
  });
});

const ITEM = ['J6301170                 1 x 79,00', 'SAPUN ZA PRAVEWE BAL        79,00 A'];

describe('markers read by a Latin-only OCR', () => {
  it.each([
    'ВКУПЕН ПРОМЕТ 79,00',
    'BKYNEH NPOMET 79,00', // all Latin look-alikes
    'BKYПEH ПPOMET 79,00', // mixed scripts
    'ВКУПЕН ПРОMET 79,00',
    'BKYNEHNPOMET 79,00', // space dropped
    'BKYNEH    NPOMET:   79,00', // extra spaces and punctuation
    'bkyneh npomet 79,00', // lowercase
  ])('finds the total in %j', (totalLine) => {
    expect(parseReceiptBody([...ITEM, totalLine]).total).toBe(79);
  });

  it.each(['ДАТУМ 28-08-2026 14:35:02', 'DATYM 28-08-2026 14:35:02', 'ДATYM 28-08-2026 14:35:02', 'DATUM 28-08-2026 14:35:02'])(
    'finds the date in %j',
    (dateLine) => {
      expect(parseReceiptBody([dateLine]).purchasedAt?.toISOString()).toBe('2026-08-28T12:35:02.000Z');
    },
  );

  it('keeps the item name exactly as read (normalization is only for markers)', () => {
    const result = parseReceiptBody(['J6301170 1 x 79,00', 'MOTOR OIL BOX 79,00 A']);
    expect(result.lines[0].rawString).toBe('MOTOR OIL BOX');
  });
});

describe('VAT letter look-alikes', () => {
  const lineWithVat = (letter: string) => parseReceiptBody(['J6301170 1 x 55,50', `MLEKO 3,2% 1L        55,50 ${letter}`]).lines;

  it.each([
    ['A', VatClassEnum.Standard], // Latin A, the enum's own value
    ['А', VatClassEnum.Standard], // Cyrillic А
    ['a', VatClassEnum.Standard],
    ['B', VatClassEnum.Reduced10], // Latin B, looks identical to Cyrillic В
    ['В', VatClassEnum.Reduced10],
    ['в', VatClassEnum.Reduced10],
    ['Б', VatClassEnum.Reduced5],
    ['б', VatClassEnum.Reduced5],
    ['Г', VatClassEnum.Zero],
    ['г', VatClassEnum.Zero],
  ])('maps %j to %j', (letter, expected) => {
    const lines = lineWithVat(letter);
    expect(lines).toHaveLength(1);
    expect(lines[0].vatClass).toBe(expected);
  });

  it('keeps a Latin-B line that used to be dropped, so the total checks out', () => {
    const result = parseReceiptBody([
      'J6301170 1 x 55,50',
      'MLEKO 3,2% 1L        55,50 B',
      'BKYNEH NPOMET 55,50',
    ]);
    expect(result.lines.map((l) => l.lineTotal)).toEqual([55.5]);
    expect(result.total).toBe(55.5);
  });

  it.each(['Q', 'b', '6', 'r'])('still drops a line with an unmapped letter %j rather than guess its VAT rate', (letter) => {
    expect(lineWithVat(letter)).toEqual([]);
  });
});

describe('receipt time zone (Europe/Skopje)', () => {
  const at = (dateLine: string) => parseReceiptBody([dateLine]).purchasedAt?.toISOString();

  it('reads summer time as UTC+2 and winter time as UTC+1', () => {
    expect(at('ДАТУМ 15-07-2026 12:00:00')).toBe('2026-07-15T10:00:00.000Z');
    expect(at('ДАТУМ 15-01-2026 12:00:00')).toBe('2026-01-15T11:00:00.000Z');
  });

  it('switches offset across the spring-forward night (29 March 2026)', () => {
    expect(at('ДАТУМ 29-03-2026 01:30:00')).toBe('2026-03-29T00:30:00.000Z'); // still CET
    expect(at('ДАТУМ 29-03-2026 03:30:00')).toBe('2026-03-29T01:30:00.000Z'); // CEST
  });

  it('switches offset across the fall-back night (25 October 2026)', () => {
    expect(at('ДАТУМ 25-10-2026 01:30:00')).toBe('2026-10-24T23:30:00.000Z'); // still CEST
    expect(at('ДАТУМ 25-10-2026 04:00:00')).toBe('2026-10-25T03:00:00.000Z'); // CET
  });

  it('keeps a just-after-midnight purchase on 1 October in UTC September', () => {
    // which is why spending() buckets months AT TIME ZONE 'Europe/Skopje'
    expect(at('ДАТУМ 01-10-2026 00:30:00')).toBe('2026-09-30T22:30:00.000Z');
  });

  it('does not depend on the server process time zone', () => {
    const original = process.env.TZ;
    try {
      process.env.TZ = 'America/New_York';
      expect(at('ДАТУМ 28-08-2026 14:35:02')).toBe('2026-08-28T12:35:02.000Z');
    } finally {
      process.env.TZ = original;
    }
  });
});

describe('Spar receipts (no SKU line, wrapped item name)', () => {
  // OCR lines of a real Spar receipt, SPAR M.75 Скопје-Аеродром, 2026-10-24
  const spar = [
    'СПАР НОРТХ МАЦЕДОНИА ДООЕЛ',
    'СПАР М.75 СКОПЈЕ-АЕРОДРОМ',
    'МАТЕЈА МАТЕВСКИ 20А',
    'ДАН.БРОЈ: 4029992100497',
    'ДДВ БРОЈ: МК4029992100497',
    'ЧОКОЛАДЕН МАФИН СО ЧОКО',
    'ПАРЧ.100грСТОКСО            59,00 Б',
    '-------------------------------',
    'ПРОМЕТ ОД МАКЕДОНСКИ ПР.     0,00',
    'ВКУПНО ДДВ А=18,00%          0,00',
    'ВКУПЕН ПРОМЕТ               59,00',
    'НА КРЕДИТ                   59,00',
  ];

  it('joins the wrapped name and reads one unit', () => {
    const result = parseReceiptBody(spar);
    expect(result.total).toBe(59);
    expect(result.lines).toEqual([
      {
        rawString: 'ЧОКОЛАДЕН МАФИН СО ЧОКО ПАРЧ.100грСТОКСО',
        qty: 1,
        unitPrice: 59,
        lineTotal: 59,
        vatClass: VatClassEnum.Reduced5,
      },
    ]);
  });

  it('does not take a header line into a one-line item name', () => {
    const result = parseReceiptBody(['ДДВ БРОЈ: МК4029992100497', 'ЛЕБ БЕЛ 500ГР          39,00 Б']);
    expect(result.lines[0].rawString).toBe('ЛЕБ БЕЛ 500ГР');
  });
});

describe('Spar receipt with quantities (real, SPAR M.75, 2026-10-24)', () => {
  const spar = [
    'ДДВ БРОЈ: МК4029992100497',
    'КЕСА ЗА ПАЗАРУВАЊЕ',
    'ПЛАСТИК                      6,00 А',
    'СТОБИ ФЛИПС МАГНУС 200ГР',
    'ЕКСТРА ЛУТ                  77,00 В',
    'ПИВО СКОПСКО 1.35Л         106,00 А',
    'ПИВО СКОПСКО СМУТ 1.35Л    106,00 А',
    'ШВЕПС ТОНИК 1Л              65,00 А',
    'КРОФНИ СО ШЕЌЕР          2 x 25,00',
    '50гр СТОКСОН                50,00 Б',
    'ГУМЕНИ БОНБОНИ ФИНИ',
    '100ГР МАГИЧНИ КИЛИМИ        75,00 В',
    'ГУМЕНИ БОНБОНИ ФИНИ',
    '100ГР ПРСТЕНИ ПРАСКА        75,00 В',
    'ЏЕМ ЈАГОДА 360 ГР СПАР      85,00 Б',
    'ЛАЗАЊИ ДИВЕЛА 500ГР 109    125,00 Б',
    'ШАМПИЊОНИ СВЕЖИ 400ГР',
    'ЕКСТРА ФУНГИ               125,00 Б',
    'ТУЛУМБИ САНДЕЈ 500ГР       169,00 Б',
    'ЧИЛИТО ЧИЛИ СОС ЛУТ',
    '300ГР ДОЈПАК ГУРМАН        112,00 Б',
    '-------------------------------',
    'ПРОМЕТ ОД МАКЕДОНСКИ ПР.   311,00',
    'ВКУПНО ДДВ А=18,00%          9,92',
    'ВКУПЕН ПРОМЕТ             1176,00',
    'НА КРЕДИТ                 1176,00',
  ];

  it('reads every item, with the quantity line', () => {
    const result = parseReceiptBody(spar);
    expect(result.total).toBe(1176);
    expect(result.lines).toHaveLength(13);
    expect(result.lines.reduce((s, l) => s + l.lineTotal, 0)).toBe(1176);
    expect(result.lines[5]).toEqual({
      rawString: 'КРОФНИ СО ШЕЌЕР 50гр СТОКСОН',
      qty: 2,
      unitPrice: 25,
      lineTotal: 50,
      vatClass: VatClassEnum.Reduced5,
    });
    expect(result.lines.map((l) => l.rawString)).toContain('ПИВО СКОПСКО 1.35Л');
    expect(result.lines.map((l) => l.rawString)).toContain('ЧИЛИТО ЧИЛИ СОС ЛУТ 300ГР ДОЈПАК ГУРМАН');
  });
});
