import { describe, expect, it } from 'vitest';

import { KEY_FROM, KEY_TO, receiptMatchKey } from './receipt-match-key.helpers.js';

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
