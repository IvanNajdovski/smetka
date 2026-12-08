import { describe, expect, it } from 'vitest';

import { searchSkeleton, searchWords } from './search-skeleton.helpers.js';

describe('searchSkeleton', () => {
  it('matches the database function (migration 0097) on a mixed string', () => {
    // the output of search_skeleton() for the same text, in Postgres 17
    expect(searchSkeleton('Milka Чоколада Шампон ŠAMPON chokolate Ќебапи ЏЕМ Ljubljana')).toBe(
      'milka cokolada sampon sampon cokolate kebapi dem lublana',
    );
  });

  it.each([
    ['Чоколада', 'čokolada'],
    ['čokolada', 'chokolada'],
    ['chokolada', 'cokolada'],
    ['Скопско', 'skopsko'],
    ['ЖИТО', 'zhito'],
  ])('%s and %s are one word', (a, b) => {
    expect(searchSkeleton(a)).toBe(searchSkeleton(b));
  });

  it('splits, simplifies and caps the words of a search', () => {
    expect(searchWords('  milk   Милка chokolate ')).toEqual(['milk', 'milka', 'cokolate']);
    expect(searchWords(undefined)).toEqual([]);
    expect(searchWords('a b c d e f g h i j')).toHaveLength(8);
  });
});
