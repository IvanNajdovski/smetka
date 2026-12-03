import { describe, expect, it } from 'vitest';

import { cyrillicLookalikes, fuzzyMatchKey, KEY_FROM, KEY_TO, receiptMatchKey } from './receipt-match-key.helpers.js';

describe('receiptMatchKey', () => {
  it('maps a Cyrillic receipt line and Spar\'s Latin-typed listing to one key', () => {
    // real pair: Spar receipt vs Spar price list, 2026-10-23
    expect(receiptMatchKey('ЧОКОЛАДЕН МАФИН СО ЧОКО ПАРЧ.100грСТОКСО')).toBe(
      receiptMatchKey('ЧOKOLADEN MAFIN SO ЧOKO PARЧ.100grSTOKSO'),
    );
  });

  it('reads Spar\'s keyboard stand-ins', () => {
    expect(receiptMatchKey('SIREWE SPANA]')).toBe(receiptMatchKey('СИРЕЊЕ СПАНАЌ'));
  });

  it('keeps the two character lists the same length (they feed Postgres translate())', () => {
    expect(Array.from(KEY_FROM).length).toBe(Array.from(KEY_TO).length);
  });
});

describe('cyrillicLookalikes (website OCR reads Cyrillic as Latin)', () => {
  it.each([
    ['CANYH ДОВЕ 90ГР', 'САПУН ДОВЕ 90ГР'],
    ['ВОДА TA3MPAHA', 'ВОДА ТАЗМРАНА'],
    ['МЛЕКО КОНДЕНЗ 7.5%', 'МЛЕКО КОНДЕНЗ 7.5%'],
    ['3A KASAHYE', 'ЗА КАSАНУЕ'],
  ])('%j -> %j', (read, expected) => {
    expect(cyrillicLookalikes(read)).toBe(expected);
  });

  it('gives САПУН the same match key as the price list', () => {
    expect(receiptMatchKey(cyrillicLookalikes('CANYH ДОВЕ'))).toBe(receiptMatchKey('САПУН ДОВЕ'));
  });
});

describe('fuzzyMatchKey (the OCR fuzzy pass compares words)', () => {
  // real website scans of a KAM receipt (2026-11) and the listing each is
  it.each([
    ['CANYH ДОВЕ 90ГР MYTEP', 'САПУН ДОВЕ 90ГР ПУТЕР'],
    ['ВОДА ГАЗИРАНА KORYBYAHKA 1.5', 'ВОДА ГАЗИРАНА КОЖУВЧАНКА 1.5Л'],
    ['KAGE ГРАНД ron 200 Г', 'КАФЕ ГРАНД ГОЛД 200 Г'],
  ])('%s keeps word breaks and most letters of %s', (read, listing) => {
    const a = fuzzyMatchKey(read).split(' ');
    const b = fuzzyMatchKey(listing).split(' ');
    expect(a.length).toBe(b.length);
    expect(a.filter((w, i) => w === b[i]).length).toBeGreaterThanOrEqual(2);
  });

  it('maps both scripts to the same lowercase Latin letters', () => {
    expect(fuzzyMatchKey('САПУН ДОВЕ 90ГР')).toBe('sapun dove 90gr');
    expect(fuzzyMatchKey('CANYH, ДОВЕ/90ГР')).toBe('sapun dove 90gr');
  });

  it('folds the letters Tesseract confuses (Б/B, Л/M, Ж/K, Г/F)', () => {
    // KAM 2026-11-27: "БЕЛЛА СВЕЖО" read as "BEAMA CBEKO", "ГОЛД" as "FOAL"
    expect(fuzzyMatchKey('BEAMA CBEKO')).toBe(fuzzyMatchKey('ВЕАЛА СВЕЖО'));
    expect(fuzzyMatchKey('БЕЛЛА')).toBe(fuzzyMatchKey('ВЕММА'));
    expect(fuzzyMatchKey('FOAL')).toBe(fuzzyMatchKey('ГОАЛ'));
  });

  it('folds Spar\'s Latin-typed listings the same way as the Cyrillic receipt', () => {
    expect(fuzzyMatchKey('МЛЕКО')).toBe(fuzzyMatchKey('MLEKO'));
    expect(fuzzyMatchKey('СИРЕЊЕ')).toBe(fuzzyMatchKey('SIREWE'));
  });
});
