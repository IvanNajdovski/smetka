import { describe, expect, it } from 'vitest';

import { isContainedMatch, isNearMatch, nearMatchTokens } from './receipt-near-match.helpers.js';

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

const contained = (receipt: string, listing: string) =>
  isContainedMatch(nearMatchTokens(receipt), nearMatchTokens(listing));

// real KAM receipts (store 24, Nov 2026) against KAM's own price list
describe('receipt line longer than the listing', () => {
  it('matches when the receipt adds a size or a word', () => {
    expect(contained('ТУНА ВО МАСЛИНОВО МАСЛО РИО МАРЕ 2*80ГР', 'ТУНА ВО МАСЛИНОВО МАСЛО РИО МАРЕ')).toBe(true);
    expect(contained('РИБА ПАСТРМКА СВЕЖО ОБЕСКОСТЕНА ФИЛЕТА', 'РИБА ПАСТРМКА СВЕЖО ОБЕСКОСТЕНА')).toBe(true);
  });

  it('never matches a different size', () => {
    expect(contained('ПЕЧУРКИ КОСТЕН 300ГР НАТУРА ФРЕШ', 'ПЕЧУРКИ КОСТЕН 400ГР НАТУРА ФРЕШ')).toBe(false);
  });

  it('never matches when the listing has a word the receipt lacks', () => {
    expect(contained('ГУМЕНИ БОНБОНИ ХАРИБО МЕЧИЊА 185ГР', 'БОНБОНИ ГУМЕНИ ХАРИБО МЕЧЕ/КОЛА 300Г')).toBe(false);
    expect(contained('БИСКВИТ ИНТЕГ.ВЕЛНЕС ПОРТОК.ЧОКО.155ГР', 'ИНТЕГР. КЕКС ВЕЛНЕС ПОРТОКАЛ ЧОКОЛАДО')).toBe(false);
  });

  it('never lets a short listing or many extra words through', () => {
    expect(contained('ТУНА РИО МАРЕ 80ГР', 'ТУНА РИО')).toBe(false);
    expect(contained('ПИВО СКОПСКО СМУТ ТЕМНО КРИГЛА ЛИМЕНКА 0.5Л', 'ПИВО СКОПСКО СМУТ')).toBe(false);
  });
});
