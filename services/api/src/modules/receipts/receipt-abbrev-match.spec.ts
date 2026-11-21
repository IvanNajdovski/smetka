import { describe, expect, it } from 'vitest';
import { abbrevLeftover, abbrevTokens } from './receipt-abbrev-match.helpers.js';

const leftover = (receipt: string, listing: string) => abbrevLeftover(abbrevTokens(receipt), abbrevTokens(listing));
const match = (receipt: string, listing: string) => leftover(receipt, listing) !== undefined;

// real dm receipt #0069 (15 Nov 2026) against dm's price-list names
describe('abbrevLeftover', () => {
  it.each([
    ['БЕБИЛОВЕ ПАУЧ ПРА/БАН/ЈАБ 100Г', 'БЕБИЛОВЕ ПАУЧ ПРАСКА БАНАНА И ЈАБОЛКА 100Г'],
    ['БЕБИЛОВЕ КАШ.КИВИ/БАН/КРУШ.100Г', 'БЕБИЛОВЕ ПАУЧ КИВИ БАНАНА И КРУША 100Г'],
    ['БЕБИЛОВЕ УЖ/КАШ. БАН/АН/КО. 100Г', 'БЕБИЛОВЕ ПАУЧ БАНАНА АНАНАС И КОКОС 100Г'],
    ['ПРОФИСИМО МИР.КЕСИ ЗА ЃУБРЕ 20П', 'ПРОФИСИМО МИРИЗЛИВИ КЕСИ ЗА ЃУБРЕ СО ВРВКА 20 ПАРЧИЊА'],
    ['ДМ БИО ОВЕСНИ СНЕГУЛКИ 500Г', 'ДМ БИО СИТНИ ОВЕСНИ СНЕГУЛКИ 500Г'],
  ])('%s matches %s', (receipt, listing) => {
    expect(match(receipt, listing)).toBe(true);
  });

  it.each([
    // other flavours of the same pouch line
    ['БЕБИЛОВЕ ПАУЧ ПРА/БАН/ЈАБ 100Г', 'БЕБИЛОВЕ ПАУЧ ЈАБОЛКА БАНАНА ЦРЕША И МУСЛИ 100Г'],
    ['БЕБИЛОВЕ КАШ.КИВИ/БАН/КРУШ.100Г', 'БЕБИЛОВЕ ПАУЧ БАНАНА АНАНАС И КОКОС 100Г'],
    // a different size
    ['ДМ БИО ОВЕСНИ СНЕГУЛКИ 500Г', 'ДМ БИО ОВЕСНИ СНЕГУЛКИ 1КГ'],
    ['ПРОФИСИМО МИР.КЕСИ ЗА ЃУБРЕ 20П', 'ПРОФИСИМО БИО КЕСИ ЗА ЃУБРЕ 10Л 10 ПАРЧИЊА'],
    // too few words in common
    ['БЕБИЛОВЕ 100Г', 'БЕБИЛОВЕ ПУДРА СЕНЗИТИВ 100Г'],
  ])('%s does not match %s', (receipt, listing) => {
    expect(match(receipt, listing)).toBe(false);
  });

  it('scores another flavour of the line worse than the right one', () => {
    const receipt = 'БЕБИЛОВЕ ПАУЧ ПРА/БАН/ЈАБ 100Г';
    expect(leftover(receipt, 'БЕБИЛОВЕ ПАУЧ ПРАСКА БАНАНА И ЈАБОЛКА 100Г')).toBe(0);
    expect(leftover(receipt, 'БЕБИЛОВЕ ПАУЧ ЛУБЕНИЦА БАНАНА И ЈАБОЛКА 100Г')).toBe(2);
  });
});
