import { describe, expect, it } from 'vitest';

import { isNearMatch, nearMatchTokens } from './receipt-near-match.helpers.js';

const near = (receipt: string, listing: string) => isNearMatch(nearMatchTokens(receipt), nearMatchTokens(listing));

describe('receipt near match', () => {
  it('matches a small wording change (real Spar receipt vs its price list)', () => {
    expect(near('КРОФНИ СО ШЕЌЕР 50гр СТОКСОН', 'KROFNA SO ШEKER 50gr STOKSON')).toBe(true);
  });

  it('never matches a different size', () => {
    expect(near('КРОФНИ СО ШЕЌЕР 50гр СТОКСОН', 'KROFNA SO ШEKER 60gr STOKSON')).toBe(false);
  });

  it('never matches when a word is missing on either side', () => {
    expect(near('КРОФНИ СО ШЕЌЕР 50гр СТОКСОН', 'KROFNA SO ШE]ER 50GR')).toBe(false);
    expect(near('ПИВО СКОПСКО 1.35Л', 'PIVO SKOPSKO SMUT 1.35L')).toBe(false);
  });

  it('never matches a different flavour', () => {
    expect(near('ГУМЕНИ БОНБОНИ ФИНИ 100ГР МАГИЧНИ КИЛИМИ', 'GUMENI BONBONI FINI 100GR PRSTENI PRASKA')).toBe(false);
  });
});
