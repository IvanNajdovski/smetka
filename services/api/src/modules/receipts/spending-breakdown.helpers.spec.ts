import { describe, expect, it } from 'vitest';

import { buildSpendingBreakdown, type ISpendingCategoryRow, type ISpendingChainRow } from './spending-breakdown.helpers.js';

const chain = (id: string | null, total: number, receipts = 1): ISpendingChainRow => ({
  id, name: id ?? '', slug: id ?? '', logo_url: null, logo_on_dark: false, total, receipts,
});
const category = (id: string, department: string, total: number): ISpendingCategoryRow => ({
  id, name: id, name_en: null, name_sq: null, department_id: department, department, department_en: null, department_sq: null, total,
});

describe('buildSpendingBreakdown', () => {
  it('sums chains and nests subcategories, departments dearest first', () => {
    const result = buildSpendingBreakdown(
      '2026-12',
      [chain('vero', 600.4, 2), chain(null, 100)],
      [category('milk', 'dairy', 200), category('juice', 'drinks', 150), category('beer', 'drinks', 120)],
    );
    expect(result.total).toBe(700.4);
    expect(result.receiptCount).toBe(3);
    expect(result.chains.map((c) => c.chain?.id)).toEqual(['vero', undefined]);
    expect(result.departments.map((d) => [d.id, d.total, d.subcategories.length])).toEqual([['drinks', 270, 2], ['dairy', 200, 1]]);
    expect(result.uncategorized).toBe(230.4);
  });

  it('keeps a product filed on the department itself out of its subcategories', () => {
    const { departments } = buildSpendingBreakdown('2026-12', [chain('kam', 50)], [category('dairy', 'dairy', 50)]);
    expect(departments).toMatchObject([{ id: 'dairy', total: 50, subcategories: [] }]);
  });

  it('is empty without receipts, and never leaves a negative rest', () => {
    expect(buildSpendingBreakdown('2026-12', [], [])).toMatchObject({ total: 0, receiptCount: 0, chains: [], departments: [], uncategorized: 0 });
    expect(buildSpendingBreakdown('2026-12', [chain('kam', 220)], [category('milk', 'dairy', 220.16)]).uncategorized).toBe(0);
  });
});
