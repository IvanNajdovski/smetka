import { describe, expect, it } from 'vitest';

import { parseReceiptBody } from './receipt-parser.helpers.js';
import { matchStoreByAddress, normalizeAddress } from './receipt-store-match.helpers.js';

// Real receipts, 2026-11-02, Kisela Voda (Skopje), transcribed from the photos.
const DM = ['ФИСКАЛНА СМЕТКА', '#0286', 'ДМ ДРОГЕРИЕ МАРКТ ДООЕЛ', 'ДАМЕ ГРУЕВ 7 СКОПЈЕ', 'ПОД. 033 КАМ ЦЕНТАР',
  'ХРИСТО ТАТАРЧЕВ 47В', 'ДАН.БРОЈ: 4080012526359', 'ДДВ БРОЈ: МК4080012526359',
  'БЕБИЛОВЕ ПОДЛОГА ЗА', 'ПОВИВВАЊЕ 10     179,00 Б', 'ДМ БИО СОНЧОГЛЕДОВО', 'МАСЛО 500МЛ     145,00 Б',
  'ПРОФИСИМО КЕСИ ЗА', 'ЗАМР.КВ.3Л 10П     79,00 А', 'БАЛЕА ДЕО СПРЕЈ ПЈУР', 'СОФТ 150МЛ     79,00 А',
  'ПРОФИСИМО КЕСИ ЗА ЃУБРЕ', '10Л 75П     55,00 А', 'АУРА КАРМИН АБСОЛУТ МАТ', '640     269,00 А',
  'ДОНТОДЕНТ', 'ИНТЕРДЕНТ.ЧЕТКИ 32ПАР     155,00 А', 'БАЛЕА КР.ГЕЛ ЗА ТУШ.ПЈУР', '300МЛ     55,00 А',
  'БАЛЕА КР.ГЕЛ ЗА ТУШ.ПЈУР', '300МЛ     55,00 А', 'БАЛЕА ДЕО СПРЕЈ ПЈУР', 'СОФТ 150МЛ     79,00 А',
  '- - - - - - - - - - - - - - -', 'ПРОМЕТ ОД МАКЕДОНСКИ ПР.     0,00', 'ВКУПЕН ПРОМЕТ     1150,00',
  'ВКУПНО ДДВ     141,43', 'НА КРЕДИТ     1150,00', '0133699   ДАТУМ 02-11-2026   18:12:32'];
const ZEGIN = ['ФИСКАЛНА СМЕТКА', '#0038', 'МОЈА АПТЕКА П.З.У.АПТЕКА СКОПЈЕ', 'ИВАН АГОВСКИ 7/ЛОК.2',
  'МОЈА АПТЕКА КИСЕЛА ВОДА 3 СКОПЈЕ', 'ХРИСТО ТАТАРЧЕВ 47В/2БР.1', 'ДАН.БРОЈ: 4030008017957', 'ДДВ БРОЈ: МК4030008017957',
  '3 x 109,00', 'ПАК-СЛЕЕПИ АЦУА ЦАРЕ БАБИ   327,00 А', '- - - - - - - - - - - - - - -',
  'ВКУПЕН ПРОМЕТ   327,00', 'Vrab:null', 'СО КАРТИЧКА   327,00', '0018280   ДАТУМ 02-11-2026   18:16:42'];
const KAM_HEADER = ['ФИСКАЛНА СМЕТКА', '#0255', 'КАМ ДОО ИЛИНДЕН', '35 БР 39', 'КАМ МАРКЕТ БР.24   КИСЕЛА ВОДА',
  'ХРИСТО ТАТАРЧЕВ 47 В-СКОПЈЕ', 'ДАН.БРОЈ: 4030999361839', 'ДДВ БРОЈ: МК4430005100312'];

describe('receipt header (real receipts, 2026-11-02)', () => {
  it('dm: tax number, header lines and every item, total checks out', () => {
    const r = parseReceiptBody(DM);
    expect(r.taxNumbers).toEqual(['4080012526359']);
    expect(r.headerLines).toEqual(['ДМ ДРОГЕРИЕ МАРКТ ДООЕЛ', 'ДАМЕ ГРУЕВ 7 СКОПЈЕ', 'ПОД. 033 КАМ ЦЕНТАР', 'ХРИСТО ТАТАРЧЕВ 47В']);
    expect(r.lines).toHaveLength(10);
    expect(r.total).toBe(1150);
    expect(r.lines.reduce((s, l) => s + l.lineTotal, 0)).toBe(1150);
  });

  it('Moja Apteka (Zegin): tax number and the 3 x 109 line', () => {
    const r = parseReceiptBody(ZEGIN);
    expect(r.taxNumbers).toEqual(['4030008017957']);
    expect(r.lines).toEqual([expect.objectContaining({ rawString: 'ПАК-СЛЕЕПИ АЦУА ЦАРЕ БАБИ', qty: 3, unitPrice: 109, lineTotal: 327 })]);
  });

  it('KAM prints two different numbers; both are kept', () => {
    expect(parseReceiptBody(KAM_HEADER).taxNumbers).toEqual(['4030999361839', '4430005100312']);
  });

  it('reads the markers through a Latin-only OCR', () => {
    expect(parseReceiptBody(['ДДB БPOJ: MK4080012526359']).taxNumbers).toEqual(['4080012526359']);
  });
});

describe('matchStoreByAddress', () => {
  // real KAM store rows (ingest store list), the receipt's store is "24"
  const kam = [
    { id: '24', address: 'ул. Христо Татарчев бр. 47 В' },
    { id: '31', address: 'Бул. Македонско Косовска Бригада бр.67' },
    { id: '7', address: 'ул. Христо Татарчев бр. 12' },
  ];

  it('finds the store whose street and number are in the header', () => {
    expect(matchStoreByAddress(parseReceiptBody(KAM_HEADER).headerLines, kam)).toBe('24');
  });

  it('normalizes street words and punctuation away', () => {
    expect(normalizeAddress('ул. Христо Татарчев бр. 47 В')).toBe('ХРИСТОТАТАРЧЕВ47В');
    expect(normalizeAddress('ХРИСТО ТАТАРЧЕВ 47 В-СКОПЈЕ')).toBe('ХРИСТОТАТАРЧЕВ47ВСКОПЈЕ');
  });

  it("ignores Zegin's name-only branches, even one called МОЈА АПТЕКА", () => {
    const zegin = [{ id: '76', address: 'МОЈА АПТЕКА' }, { id: '03', address: 'К.ВОДА 1' }, { id: '34', address: 'К.ВОДА 2' }];
    expect(matchStoreByAddress(parseReceiptBody(ZEGIN).headerLines, zegin)).toBeUndefined();
  });

  it('takes the only store of a one-store chain (dm national list)', () => {
    expect(matchStoreByAddress([], [{ id: 'national', address: 'National' }])).toBe('national');
  });

  it('gives up when two stores match', () => {
    const twins = [{ id: 'a', address: 'Христо Татарчев 47' }, { id: 'b', address: 'Христо Татарчев 47 В' }];
    expect(matchStoreByAddress(parseReceiptBody(KAM_HEADER).headerLines, twins)).toBeUndefined();
  });

  // Tinex #0136 and Vero #0287, 2026-11-26/27
  it("prefers the branch's address over the company seat printed above it (Tinex)", () => {
    const header = ['ТИНЕКС МАРКЕТ ДООЕЛ СКОПЈЕ', 'ВАСИЛ ЃОРГОВ 16-1/МАН.1', 'ПОД.СУПЕР ТИНЕКС ЕАСТ ГАТЕ СКОПЈЕ', 'БЕЛАСИЦА 2'];
    const tinex = [
      { id: 'zebra', address: 'ул. Васил Ѓоргов бр. 16' },
      { id: 'eastgate', address: 'ул. Беласица бр. 2 (East Gate Mall)' },
    ];
    expect(matchStoreByAddress(header, tinex)).toBe('eastgate');
  });

  it('tells two stores at one address apart by the store name in the header (Vero 9 vs Џамбо 1)', () => {
    const header = ['ВЕРОПУЛОС ДООЕЛ', 'БУЛ. КОЧО РАЦИН 1-СКОПЈЕ', 'СУПЕРМАРКЕТ ВЕРО 9', 'БУЛ. КОЧО РАЦИН 1-СКОПЈЕ'];
    const vero = [
      { id: 'vero9', name: 'ВЕРО 9', address: 'Бул. Кочо Рацин бр.1' },
      { id: 'jumbo1', name: 'ЏАМБО 1', address: 'Бул. Кочо Рацин бр.1' },
    ];
    expect(matchStoreByAddress(header, vero)).toBe('vero9');
  });
});

describe('Ramstore receipt #0180, Capital Mall (2026-10-21)', () => {
  const RAMSTORE = ['ФИСКАЛНА СМЕТКА', '#0180', 'РАМСТОРЕ МАКЕДОНИЈА ДОО', 'СВ. КИРИЛ И МЕТОДИЈ 13-СКОПЈЕ', 'КАПИТАЛ МОЛ',
    'БУЛ.ЈАНЕ САНДАНСКИ 71 А-СКОПЈЕ', 'П О В Е Л Е Т Е  П О В Т О Р Н О !', 'ДАН.БРОЈ: 4030003488730',
    'ДДВ БРОЈ: МК4030003488730', 'КОКА КОЛА ПЕТ 0.45Л     43,00 А', 'ПЕЛИСТЕРКА ГАЗИРАНА', '0.5Л     22,00 А',
    'ФРУКТАЛ СОК ОД ПОРТО', 'КАЛ 50% 0.2Л     26,00 А', '- - - - - - - - - - - - - - -',
    'ПРОМЕТ ОД МАКЕДОНСКИ ПР.     91,00', 'ВКУПНО ДДВ     13,88', 'ВКУПЕН ПРОМЕТ     91,00', 'НА КРЕДИТ     91,00',
    '0500442   ДАТУМ 21-10-2026   18:17:50'];
  const seat = { id: 'seat', address: 'ул. Св. Кирил и Методиј бр. 13' };
  const mall = { id: 'mall', address: 'бул. Јане Сандански бр. 71' };
  const names = (lines: string[]) => parseReceiptBody(lines).lines.map((l) => l.rawString);

  it('joins a name cut mid-word, keeps the space between words', () => {
    const r = parseReceiptBody(RAMSTORE);
    expect(r.taxNumbers).toEqual(['4030003488730']);
    expect(r.total).toBe(91);
    expect(names(RAMSTORE)).toEqual(['КОКА КОЛА ПЕТ 0.45Л', 'ПЕЛИСТЕРКА ГАЗИРАНА 0.5Л', 'ФРУКТАЛ СОК ОД ПОРТОКАЛ 50% 0.2Л']);
  });

  it('joins with a misread digit in the tax number, and only for Ramstore', () => {
    expect(names(RAMSTORE.map((l) => l.replace('4030003488730', '4030003468730')))[2]).toContain('ПОРТОКАЛ');
    expect(names(RAMSTORE.map((l) => l.replace('4030003488730', '4029992100497')))[2]).toContain('ПОРТО КАЛ');
  });

  it("finds the store below the company's seat, never the seat itself", () => {
    const header = parseReceiptBody(RAMSTORE).headerLines;
    expect(matchStoreByAddress(header, [seat, mall])).toBe('mall');
    expect(matchStoreByAddress(header, [seat, { id: 'other', address: 'Партизанска 5' }])).toBeUndefined();
  });
});
