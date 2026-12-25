import { describe, expect, it } from 'vitest';

import { groupByDepartment } from './departments';

const dairy = { id: 'dairy', name: 'Млечни' };
const drinks = { id: 'drinks', name: 'Пијалаци' };
const prices = new Map([['milk', 60], ['yogurt', 25.5], ['water', 30]]);
const group = (items: Parameters<typeof groupByDepartment>[0], products?: Parameters<typeof groupByDepartment>[1]) =>
  groupByDepartment(items, products, (id) => prices.get(id), (d) => d.name).map((g) => [g.key, g.items.map((i) => i.id), g.total]);

describe('groupByDepartment', () => {
  it('groups by name, whatever each costs, with products of no department last', () => {
    expect(
      group([
        { id: 'bag', qty: 1 },
        { id: 'water', qty: 10, department: drinks },
        { id: 'milk', qty: 2, department: dairy },
        { id: 'yogurt', qty: 1, department: dairy },
      ]),
    ).toEqual([
      ['dairy', ['milk', 'yogurt'], 145.5],
      ['drinks', ['water'], 300],
      ['other', ['bag'], undefined],
    ]);
  });

  it('takes the department of a product just added from the prices', () => {
    expect(group([{ id: 'milk', qty: 1 }], [{ goldProductId: 'milk', department: dairy }])).toEqual([['dairy', ['milk'], 60]]);
  });

  it('gives no sum when a product has no price, rather than counting it as free', () => {
    expect(
      group([
        { id: 'cheese', qty: 1, department: dairy },
        { id: 'milk', qty: 1, department: dairy },
      ]),
    ).toEqual([['dairy', ['cheese', 'milk'], undefined]]);
  });
});
