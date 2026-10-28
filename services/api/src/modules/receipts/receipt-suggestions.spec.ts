import { describe, expect, it } from 'vitest';

import { compareSuggestions } from './receipts.service.js';

const s = (rawString: string, latestPrice: number | undefined, priceMatches = false) => ({
  silverProductId: rawString,
  rawString,
  latestPrice,
  priceMatches,
});

describe('compareSuggestions', () => {
  it('puts price matches first, then the closest price, then listings with no price', () => {
    const rows = [
      s('ВИНО СТОБИ АНТИГОНА ЦРВЕНО 0.75Л', 290),
      s('ВИНО СТОБИ АНТИГОНА БЕЛО 0.75Л', undefined),
      s('ВИНО СТОБИ АНТИГОНА РОЗЕ 0.75Л', 265, true),
      s('ВИНО СТОБИ АНТИГОНА БЕЛО 1.5Л', 270),
    ].sort(compareSuggestions(265));
    expect(rows.map((r) => r.rawString)).toEqual([
      'ВИНО СТОБИ АНТИГОНА РОЗЕ 0.75Л',
      'ВИНО СТОБИ АНТИГОНА БЕЛО 1.5Л',
      'ВИНО СТОБИ АНТИГОНА ЦРВЕНО 0.75Л',
      'ВИНО СТОБИ АНТИГОНА БЕЛО 0.75Л',
    ]);
  });
});
