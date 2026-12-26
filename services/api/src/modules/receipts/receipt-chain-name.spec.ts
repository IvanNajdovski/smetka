import { describe, expect, it } from 'vitest';

import { guessChainFromHeader } from './receipt-chain-ai.helpers.js';
import { chainByPrintedName, shopLines } from './receipt-chain-name.helpers.js';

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

describe('shopLines', () => {
  it('stops at the first price, so a product name is never taken for a shop', () => {
    expect(shopLines(['ПРОДАВНИЦА', 'УЛИЦА 5', 'АМАРО ЛИКЕР   450,00 А', 'КАФЕ'])).toEqual(['ПРОДАВНИЦА', 'УЛИЦА 5']);
  });
});

describe('guessChainFromHeader', () => {
  const chains = [{ slug: 'kipper', name: 'Kipper' }];
  const answer = (text: string, status = 200) =>
    (async () => new Response(JSON.stringify({ candidates: [{ content: { parts: [{ text }] } }] }), { status })) as unknown as typeof fetch;
  const guess = (fetchImpl: typeof fetch) => guessChainFromHeader(['КНПЕР'], chains, { env: {}, fetchImpl });

  it('takes a chain from the list only', async () => {
    expect(await guess(answer('{"chain":"kipper"}'))).toBe('kipper');
    expect(await guess(answer('{"chain":"none"}'))).toBeUndefined();
    expect(await guess(answer('{"chain":"lidl"}'))).toBeUndefined();
  });

  it('is no answer when the model fails, never an error', async () => {
    expect(await guess(answer('not json'))).toBeUndefined();
    expect(await guess(answer('{}', 503))).toBeUndefined();
    expect(await guess(async () => { throw new Error('down'); })).toBeUndefined();
  });
});
