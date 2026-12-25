import { describe, expect, it } from 'vitest';

import { VatClassEnum } from '@smetka/shared-types';

import { parseQrPayload, parseReceiptBody, printedReceiptNumber } from './receipt-parser.helpers.js';

describe('parseReceiptBody', () => {
  it('splits two items OCR joined into one row (website scan of a KAM receipt)', () => {
    const body = parseReceiptBody([
      'ДДВ БРОЈ МК4030000000000',
      'ВЦ САПУН ЗА КАЗАНЧЕ БЛУ ОКЕАН КЛИНКО2 45 52,00 А ВЦ САПУН ЗА КАЗАНЧЕ БЛУ ОКЕАН КЛИНКО2 45 52,00 А',
      'ВКУПЕН ПРОМЕТ 104,00',
    ]);

    expect(body.lines.map((l) => l.lineTotal)).toEqual([52, 52]);
    expect(body.lines[1].rawString).toBe('ВЦ САПУН ЗА КАЗАНЧЕ БЛУ ОКЕАН КЛИНКО2 45');
  });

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
  const payload = (prefix: string, tail: number[]) => Buffer.concat([Buffer.from(prefix, 'latin1'), Buffer.from(tail)]);

  // real codes (2026-12-03): the receipt number is the little-endian counter
  // after the ASCII prefix, which matches the number printed beside ДАТУМ
  it.each([
    ['KAM 26-11-2026', 'AC455113913AC455113913AC00266173', [0xee, 0x01, 0x01, 0x00, 0x00, 0x00], '0066030'],
    ['Spar 12-11-2026', 'AC455111293AC455111293AC00239136', [0x15, 0xea, 0x04, 0x00, 0x00, 0x00], '0322069'],
    ['dm 15-11-2026', 'AC455111220AC455111220AC00238977', [0x1c, 0xd3, 0x01, 0x00, 0x00, 0x00], '0119580'],
  ])('%s: the printed receipt number', (_label, prefix, tail, receiptNumber) => {
    const serial = prefix.slice(0, 11);
    expect(parseQrPayload(payload(prefix, tail))).toMatchObject({ deviceSerial: serial, receiptNumber });
  });

  it('two receipts from the same register get different numbers (the bug: both keyed 00266360)', () => {
    const prefix = 'AC455113911AC455113911AC00266360';
    const first = parseQrPayload(payload(prefix, [0x53, 0xa0, 0x02, 0x00, 0x00]));
    const second = parseQrPayload(payload(prefix, [0x54, 0xa0, 0x02, 0x00, 0x00]));
    expect(first.receiptNumber).toBe('0172115');
    expect(second.receiptNumber).toBe('0172116');
  });

  it('a counter whose first byte is an ASCII digit is not swallowed by the prefix', () => {
    // 0x35 = '5'
    const result = parseQrPayload(payload('AC455113911AC455113911AC00266360', [0x35, 0x01, 0x00, 0x00, 0x00]));
    expect(result.receiptNumber).toBe(String(0x0135).padStart(7, '0'));
  });

  it('reads a real Data Matrix payload (KAM, 2026-11-23)', () => {
    const real = Buffer.from(
      'QUM0NTUxMTM5MTFBQzQ1NTExMzkxMUFDMDAyNjYzNjBToAIAAAAAAEq7ifEH6VJ0pkVZnY6pH4YrpyoGz0c2MgJJNt70mdxTfK9GTjywo9i6S0tNKZC2eAMJNX9B5Ln+3k4elyHDdc89498AvruKXcJgLUsWov2lchJ+UnHlyFDTSJxjLtSSyQ==',
      'base64',
    );
    expect(parseQrPayload(real)).toMatchObject({ deviceSerial: 'AC455113911', receiptNumber: '0172115' });
  });

  it('a register printing two different serials (Spar M.75, 2026-11-15): first serial, printed number', () => {
    const real = Buffer.from(
      'QUM0NTUxMTEyOTZBQzQ1NTgwNTY2NEFDMDAyNjU0MjQ4ogAAAAAAAMnnOMAfe5aG0Cv+DPhfdUrZ4h7yziyQ7uP7dOtJRMv80F/chZd9KLX9x5aGvhq/RocyxHlN/en1d+3Vw0FfiJmn3kw7kgxoJnhNPEUMnvLAi6fADrhx4wBjLSe+dKuDLg==',
      'base64',
    );
    expect(parseQrPayload(real)).toMatchObject({ deviceSerial: 'AC455111296', receiptNumber: '0041528' });
  });

  it('leaves the number out when a UTF-8 decode lost the counter', () => {
    const lossy = payload('AC455113913AC455113913AC00266173', [0xef, 0xbf, 0xbd, 0x01, 0x01, 0x00]);
    expect(parseQrPayload(lossy)).toMatchObject({ deviceSerial: 'AC455113913' });
    expect(parseQrPayload(lossy).receiptNumber).toBeUndefined();
  });

  it('a counter decoded as one valid UTF-8 character is lost too (C3 A9 -> E9)', () => {
    const lossy = payload('AC455113913AC455113913AC00266173', [0xe9, 0x01, 0x00, 0x00, 0x00, 0xef, 0xbf, 0xbd]);
    expect(parseQrPayload(lossy).receiptNumber).toBeUndefined();
  });

  it('an ASCII counter survives a UTF-8 decode', () => {
    const lossy = payload('AC455113913AC455113913AC00266173', [0x2a, 0x01, 0x00, 0x00, 0x00, 0xef, 0xbf, 0xbd]);
    expect(parseQrPayload(lossy).receiptNumber).toBe('0000298');
  });

  it('leaves the number out when no counter follows the prefix', () => {
    const cut = Buffer.from('AC123456789AC123456789AC00042', 'latin1');
    expect(parseQrPayload(cut).receiptNumber).toBeUndefined();
  });

  it('throws on a payload that does not match the expected shape', () => {
    expect(() => parseQrPayload(Buffer.from('not a receipt', 'latin1'))).toThrow();
  });
});

describe('printedReceiptNumber', () => {
  const none = Buffer.alloc(0);
  // KAM 0172115: 53 a0 02 00 as the phone sends it
  const kamTail = Buffer.from([0x53, 0xef, 0xbf, 0xbd, 0x02, 0x00, 0x00]);

  it.each([
    ['on the date line', ['0041528   ДАТУМ 15-11-2026 19:05:30'], '0041528'],
    ['Vero, with ЧАС', ['0467808  ДАТУМ 21-10-2026 ЧАС 18:42:38'], '0467808'],
    ['alone on the line above', ['0041528', 'ДАТУМ 15-11-2026 19:05:30'], '0041528'],
  ])('%s', (_label, lines, expected) => {
    expect(printedReceiptNumber(lines, none)).toBe(expected);
  });

  it('keeps a number the lost counter agrees with', () => {
    expect(printedReceiptNumber(['0172115   ДАТУМ 23-11-2026 12:00:00'], kamTail)).toBe('0172115');
  });

  it('turns a slashed zero read as 8 back, by what is left of the counter', () => {
    expect(printedReceiptNumber(['8172115   ДАТУМ 23-11-2026 12:00:00'], kamTail)).toBe('0172115');
  });

  it('is undefined without a number beside the date', () => {
    expect(printedReceiptNumber(['ДАН.БРОЈ: 4029992100497', 'ДАТУМ 15-11-2026 19:05:30'], none)).toBeUndefined();
    expect(printedReceiptNumber(['0041528'], none)).toBeUndefined();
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
    ['b', VatClassEnum.Reduced5], // Tesseract's read of a printed Б (KAM, 2026-11-23)
    ['6', VatClassEnum.Reduced5], // Tesseract again, after a two-decimal price (Spar, Vero)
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

  it.each(['Q', 'r'])('still drops a line with an unmapped letter %j rather than guess its VAT rate', (letter) => {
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

describe('real receipts from five chains (2026-10-24)', () => {
  const H = 'ДДВ БРОЈ: МК4030008017957';
  const sep = '- - - - - - - - - - - - - - - - -';
  const names = (ocr: string[]) => parseReceiptBody(ocr).lines.map((l) => [l.rawString, l.qty, l.unitPrice, l.lineTotal, l.vatClass]);

  it('Zegin: quantity line above the item', () => {
    const r = parseReceiptBody([H, '2 x 109,00', 'ПАК-СЛЕЕПИ АЦУА ЦАРЕ БАБИ   218,00 А', '1 x 64,00', 'ПАК-ЛИТТЛЕ АНГЕЛ РОСИЕ ОР    64,00 Б', sep,
      'ПРОМЕТ ОД МАКЕДОНСКИ ПР.     0,00', 'ВКУПЕН ПРОМЕТ   282,00', 'Vrab:906166', 'СО КАРТИЧКА   282,00', '0003300   ДАТУМ 11-09-2026   14:13:14']);
    expect(r.lines.map((l) => [l.rawString, l.qty, l.unitPrice, l.lineTotal])).toEqual([
      ['ПАК-СЛЕЕПИ АЦУА ЦАРЕ БАБИ', 2, 109, 218],
      ['ПАК-ЛИТТЛЕ АНГЕЛ РОСИЕ ОР', 1, 64, 64],
    ]);
    expect(r.total).toBe(282);
    expect(r.purchasedAt).toBeDefined();
  });

  it('dm: name over two lines, total on its own line too', () => {
    expect(names([H, 'ГОРСКА НЕГАЗИРАНА ВОДА 1Л    23,00 А', 'БЕБИЛОВЕ ПЕЛ. Г.5+', '11-18КГ 34ПАР          399,00 Б', sep])).toEqual([
      ['ГОРСКА НЕГАЗИРАНА ВОДА 1Л', 1, 23, 23, VatClassEnum.Standard],
      ['БЕБИЛОВЕ ПЕЛ. Г.5+ 11-18КГ 34ПАР', 1, 399, 399, VatClassEnum.Reduced5],
    ]);
    expect(names([H, 'ЕСЕНС ЛЕ ЧЕТКА/РУМЕНИЛО', 'ГЛИМЕ ИБ', '229,00 А', 'БАЛЕА УРЕА СТИК ЗА НЕГА', '50Г     245,00 А', sep])).toEqual([
      ['ЕСЕНС ЛЕ ЧЕТКА/РУМЕНИЛО ГЛИМЕ ИБ', 1, 229, 229, VatClassEnum.Standard],
      ['БАЛЕА УРЕА СТИК ЗА НЕГА 50Г', 1, 245, 245, VatClassEnum.Standard],
    ]);
  });

  it('KAM: weighed goods and quantities, total rounded to the denar', () => {
    const r = parseReceiptBody([H, '0,784 x 75,00', 'КРАСТАВИЦА      58,80 Б', 'ПИПЕРКА ЦРВЕНА      0,314 x 95,00', 'КАПИЈА     29,83 Б',
      'МАЈОНЕЗ ТОМИ ДОЈПАК 380ГР   149,00 В', 'ТЕСТЕНИНИ ФУСИЛИ РЕГИА', '500Г СПИРАЛИ    44,00 Б', 'СУНЃЕР ЗА САДОВИ АНТЕСТО', '10/1     45,00 А',
      '0,218 x 129,00', 'ДОМАТ РОЗЕ     28,12 Б', 'ЈОГУРТ ИМБ 2.8% 250ГР    25,00 Б', 'ЈОГУРТ ИМБ 2.8%       5 x 25,00', '250ГР    125,00 Б',
      'КЕСИ ЗА СЕНДВИЧИ КАЗАКАМ', '100/1     35,00 А', 'СОС ЛУТ ЧИЛИ ГУРМАН 250Г    75,00 Б', 'МЛЕКО КОНДЕНЗ 7.5%     57,00 Б', 'МЛЕКО КОНДЕНЗ 7.5%     57,00 Б',
      'МАЛИНА ЗАМРЗНАТА КАНЧЕ', '250ГР САНИ Ф    129,00 Б', 'ГУМЕНИ БОН.ОВОШНО ПОЛ. И', 'ЈОГУРТ ШТОРК90Г    52,00 В', sep, 'ВКУПЕН ПРОМЕТ   910,00']);
    expect(r.lines).toHaveLength(14);
    expect(r.lines[0]).toMatchObject({ rawString: 'КРАСТАВИЦА', qty: 0.784, unitPrice: 75, lineTotal: 58.8 });
    expect(r.lines[1]).toMatchObject({ rawString: 'ПИПЕРКА ЦРВЕНА КАПИЈА', qty: 0.314, unitPrice: 95, lineTotal: 29.83 });
    expect(r.lines[7]).toMatchObject({ rawString: 'ЈОГУРТ ИМБ 2.8% 250ГР', qty: 5, unitPrice: 25, lineTotal: 125 });
    const sum = r.lines.reduce((s, l) => s + l.lineTotal, 0);
    expect(Math.abs(sum - (r.total as number))).toBeLessThanOrEqual(0.5);
  });

  it('KAM: footer amounts a line below their labels (real, КАМ МАРКЕТ БР.24, #0293, 2026-10-29)', () => {
    const r = parseReceiptBody(['ДДВ БРОЈ: МК4430005100312',
      'ВОДА НЕГАЗИРАНА          6 x 26,00', 'ИЗВОРСКА 1.5Л     156,00 А',
      'РИБА ПАСТРМКА      0,415 x 769,00', 'СВЕЖО ОБЕСКОСТЕНА ФИЛЕТА    319,14 Б',
      'РИБА ПАСТРМКА      0,6 x 769,00', 'СВЕЖО ОБЕСКОСТЕНА ФИЛЕТА    461,40 Б',
      'МАНДАРИНА', '69,00 Б', '0,4 x 69,00', 'МАНДАРИНА', '27,60 Б',
      '2,104 x 49,00', 'КОМПИР ПАКУВАН', '103,10 Б', '0,896 x 89,00', 'ПОРТОКАЛ', '79,74 Б',
      'ПЕЧУРКИ КОСТЕН 300ГР', 'НАТУРА ФРЕШ', '89,00 Б', '0,864 x 75,00', 'КРУШИ', '64,80 Б',
      'КОПАН МИСИРКИН     0,912 x 299,00', 'СВЕЖ 1КГР ВИНДИЈА    272,69 Б',
      'КОПАН МИСИРКИН     0,848 x 299,00', 'СВЕЖ 1КГР ВИНДИЈА    253,55 Б',
      'МЛЕКО КОНДЕНЗ 7.5%', '57,00 Б', '2,366 x 58,00', 'КРАСТАВИЦА', '137,23 Б', sep,
      'ПРОМЕТ ОД МАКЕДОНСКИ ПР.  1138,57', 'ВКУПНО ДДВ А=18,00%   23,80', 'ВКУПЕН ПРОМЕТ', 'ВКУПНО ДДВ   2090,00',
      'ВКУПНО ДДВ А=18,00%   115,91', 'НА КРЕДИТ   2090,00', '0052927   ДАТУМ 29-10-2026   14:20:14']);
    expect(r.lines).toHaveLength(13);
    expect(r.lines[3]).toMatchObject({ rawString: 'МАНДАРИНА', qty: 1, unitPrice: 69, lineTotal: 69 });
    expect(r.lines[7]).toMatchObject({ rawString: 'ПЕЧУРКИ КОСТЕН 300ГР НАТУРА ФРЕШ', qty: 1, lineTotal: 89 });
    expect(r.lines[9]).toMatchObject({ rawString: 'КОПАН МИСИРКИН СВЕЖ 1КГР ВИНДИЈА', qty: 0.912, unitPrice: 299 });
    expect(r.total).toBe(2090);
    const sum = r.lines.reduce((s, l) => s + l.lineTotal, 0);
    expect(Math.abs(sum - 2090)).toBeLessThanOrEqual(0.5);
  });

  it('Vero: 8-digit SKU line, "ДАТУМ ... ЧАС ..."', () => {
    const r = parseReceiptBody(['[101-578230]', 'ДДВ БРОЈ: МК4030996253296', '25768671          1 x 65,00', 'ШВЕПС ЗЕРО ТОНИК 1Л     65,00 А',
      '06101022          1 x 59,00', 'ЈОГУРТ КРИ КРИ ГРЧКИ    59,00 Б', sep, '[101-578230] Поени+:40', 'ВКУПЕН ПРОМЕТ   124,00', '0467808  ДАТУМ 21-10-2026 ЧАС 18:42:38']);
    expect(r.lines).toEqual([
      { chainSku: '25768671', rawString: 'ШВЕПС ЗЕРО ТОНИК 1Л', qty: 1, unitPrice: 65, lineTotal: 65, vatClass: VatClassEnum.Standard },
      { chainSku: '06101022', rawString: 'ЈОГУРТ КРИ КРИ ГРЧКИ', qty: 1, unitPrice: 59, lineTotal: 59, vatClass: VatClassEnum.Reduced5 },
    ]);
    expect(r.purchasedAt).toBeDefined();
  });
});
