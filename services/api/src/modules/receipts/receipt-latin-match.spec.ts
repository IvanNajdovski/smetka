import { describe, expect, it } from 'vitest';

import { LATIN_NAME_FROM, LATIN_NAME_TO, latinNameKey, packUnitsOf } from './receipt-latin-match.helpers.js';

describe('latinNameKey', () => {
  // Zegin receipt 0021706 (2026-12-23) against its price list
  it.each([
    ['ПАК-ВИРАНТО ХОТ кесицки Д', 'VIRANTO HOT kesicki Drink for you x 8'],
    ['КЕС-ПРОВЕН УРГЕНТ Ц Евери', 'PROVEN URGENT C Everyday Immune'],
    ['ПАК-СЛЕЕПИ АЦУА ЦАРЕ БАБИ', 'SLEEPY AQUA CARE BABY WET WIPES'],
  ])('%s starts %s', (printed, listing) => {
    expect(latinNameKey(listing).startsWith(latinNameKey(printed))).toBe(true);
  });

  it('keeps a hyphen that is not a unit prefix', () => {
    expect(latinNameKey('КОКА-КОЛА 1Л')).toBe('kokakola1l');
    expect(latinNameKey('ТИП-500 БРАШНО')).toBe('tip500brasno');
  });

  it('maps letter to letter, for translate()', () => {
    expect(Array.from(LATIN_NAME_FROM)).toHaveLength(Array.from(LATIN_NAME_TO).length);
    expect(new Set(LATIN_NAME_FROM).size).toBe(Array.from(LATIN_NAME_FROM).length);
  });
});

describe('packUnitsOf', () => {
  it.each([
    [49, 392, 8],
    [30.37, 911, 30],
  ])('%d of a %d den pack: %d units', (unit, pack, units) => expect(packUnitsOf(unit, pack)).toBe(units));

  it.each([
    ['the whole pack', 87, 87],
    ['half price, not half a pack', 50, 100],
    ['no whole count gives it', 30.37, 900],
    ['a free item', 0, 100],
    ['dearer than the pack', 120, 100],
  ])('%s: no units', (_, unit, pack) => expect(packUnitsOf(unit, pack)).toBeUndefined());
});
