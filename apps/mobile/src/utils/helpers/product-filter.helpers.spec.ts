import { describe, expect, it } from 'vitest';

import { canKeepPreviousProducts } from './product-filter.helpers';

describe('canKeepPreviousProducts', () => {
  it('keeps the results while a search is refined', () => {
    expect(canKeepPreviousProducts({ q: 'мле' }, { q: 'млеко' })).toBe(true);
    expect(canKeepPreviousProducts({ q: 'млеко' }, { q: 'мле' })).toBe(true);
    expect(canKeepPreviousProducts({ q: 'Мле' }, { q: 'млеко' })).toBe(true);
    expect(canKeepPreviousProducts({ q: 'мле', departmentId: 'dairy' }, { q: 'млеко', departmentId: 'dairy' })).toBe(true);
  });

  it.each([
    ['an unrelated search', { q: 'млеко' }, { q: 'сок' }],
    ['an unrelated search in one department', { q: 'млеко', departmentId: 'dairy' }, { q: 'сок', departmentId: 'dairy' }],
    ['the search cleared', { q: 'млеко', departmentId: 'dairy' }, { departmentId: 'dairy' }],
    ['another department', { departmentId: 'dairy' }, { departmentId: 'drinks' }],
    ['another department, same search', { q: 'сок', departmentId: 'dairy' }, { q: 'сок', departmentId: 'drinks' }],
    ['another subcategory', { departmentId: 'dairy', categoryId: 'milk' }, { departmentId: 'dairy', categoryId: 'yogurt' }],
    ["a brand's other category", { brandId: 'b' }, { brandId: 'b', categoryId: 'milk' }],
    ['another collection, same search', { q: 'сок', collection: 'posno' }, { q: 'сок', collection: 'new-year' }],
    ['the first department picked', {}, { departmentId: 'dairy' }],
    ['the first search typed', {}, { q: 'млеко' }],
    ['nothing before', undefined, { q: 'млеко' }],
  ])('drops them for %s', (_, previous, next) => {
    expect(canKeepPreviousProducts(previous, next)).toBe(false);
  });
});
