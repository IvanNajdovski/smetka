import { describe, expect, it } from 'vitest';

import { chainByPrintedName } from './receipt-chain-name.helpers.js';

describe('chainByPrintedName', () => {
  it.each([
    [['КИПЕР МАРКЕТ ДООЕЛ', 'ПАРТИЗАНСКИ ОДРЕДИ 10'], 'kipper', true],
    // a Latin look-alike read among Cyrillic letters
    [['KИПEР ДОО СКОПЈЕ'], 'kipper', true],
    [['ЖИТО МАРКЕТИ ДООЕЛ ВЕЛЕС'], 'zito', true],
    [['ЗУР МАРКЕТ ДООЕЛ СКОПЈЕ'], 'zurmarket', true],
    [['ДИМ МАРКЕТ 4'], 'dim', false],
    [['ПЗУ АПТЕКА ВИОЛА'], 'viola', false],
    [['АМАРО ДООЕЛ'], 'amaro', false],
    [['КОМПАНИЈА АТАНАСОВСКИ ДОО ИЛИНДЕН'], 'atanasovski', false],
    // real headers, tax number left out
    [['СТОКОМАК ДОО СКОПЈЕ', 'СТОЈКА ЦЕКОВА 62/30/КАТ2', 'СТОКОМАК  ПРОДАВНИЦА БР 03'], 'stokomak', true],
    [['КАМ ДОО ИЛИНДЕН', '35 БР 39', 'КАМ МАРКЕТ БР.24   КИСЕЛА ВОДА'], 'kam', true],
    [['ДМ ДРОГЕРИЕ МАРКТ ДООЕЛ', 'ДАМЕ ГРУЕВ 7 СКОПЈЕ', 'ПОД. 033 КАМ ЦЕНТАР'], 'dm_mk', true],
    [['МОЈА АПТЕКА П.З.У.АПТЕКА СКОПЈЕ'], 'zegin', true],
  ])('%j is %s', (header, slug, sure) => {
    expect(chainByPrintedName(header)).toEqual({ slug, sure });
  });

  it.each([
    // bakeries, not Жито Маркети
    [['ЖИТО ЛУКС АД СКОПЈЕ']],
    [['ЖИТО ВАРДАР ВЕЛЕС']],
    // the word inside a longer one
    [['ДИМИТАР ДООЕЛ', 'ДИМЧЕ МИРЧЕВ 5']],
    // two chains named: no guess
    [['ВИОЛА ДООЕЛ', 'ТЦ ЗЕГИН']],
    [['ПЕКАРА ИДЕАЛ']],
    [[]],
  ])('%j names no chain', (header) => {
    expect(chainByPrintedName(header)).toBeUndefined();
  });
});
