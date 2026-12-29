import { describe, expect, it } from 'vitest';

import { buildChainInflation, INFLATION_MIN_PRODUCTS } from './receipt-inflation.helpers.js';
import type { IBuildInflationInput } from './receipt-inflation.helpers.js';

const N = INFLATION_MIN_PRODUCTS;
const products = (count: number, from = 0) => Array.from({ length: count }, (_, i) => `p${i + from}`);
const chain = (id: string) => ({ id, name: id, slug: id, logo_url: null, logo_on_dark: false });
const at = (c: string, months: number, price: number, ids: string[]) => ids.map((g) => ({ g, c, months, price }));
const build = (over: Partial<IBuildInflationInput>) =>
  buildChainInflation({
    basket: products(N).map((g) => ({ g, c: 'vero', q: 1, paid: 100 })),
    prices: [],
    firstDays: [
      { c: 'vero', day: '2026-08-28' },
      { c: 'tinex', day: '2026-11-15' },
    ],
    dates: [
      { months: 0, day: '2026-12-28' },
      { months: 3, day: '2026-09-28' },
      { months: 6, day: '2026-06-28' },
      { months: 12, day: '2025-12-28' },
    ],
    chains: [chain('vero'), chain('tinex')],
    ...over,
  });

describe('buildChainInflation', () => {
  it('weighs by what was bought and compares with where it was bought', () => {
    const ids = products(N);
    const { products: count, chains } = build({
      // the first product 10 times, the rest once
      basket: ids.map((g, i) => ({ g, c: 'vero', q: i === 0 ? 10 : 1, paid: 100 })),
      prices: [
        ...at('vero', 0, 100, ids),
        ...at('vero', 3, 50, ids.slice(0, 1)),
        ...at('vero', 3, 100, ids.slice(1)),
        ...at('tinex', 0, 90, ids),
      ],
    });
    expect(count).toBe(N);
    // 29 packs at 100 now; 10 x 50 + 19 x 100 then
    expect(chains[0]).toMatchObject({
      name: 'vero',
      isUsual: true,
      periods: [{ months: 3, changePct: 20.8, products: N, totalHere: 2900, totalUsual: 2900 }],
    });
    // sold there today, but its prices only start in November
    expect(chains[1]).toMatchObject({ name: 'tinex', periods: [], noHistoryMonths: [3, 6, 12] });
    expect(chains[1].isUsual).toBeUndefined();
  });

  it('counts only products priced both then and now', () => {
    const ids = products(N + 5);
    const { chains } = build({
      basket: ids.map((g) => ({ g, c: 'vero', q: 1, paid: 100 })),
      prices: [...at('vero', 0, 110, ids.slice(0, N + 2)), ...at('vero', 3, 100, ids.slice(2))],
    });
    expect(chains[0].periods).toEqual([
      { months: 3, changePct: 10, products: N, totalHere: N * 110, totalUsual: N * 110 },
    ]);
  });

  it('leaves out a chain with too few of the products, and a period with too few', () => {
    const ids = products(N);
    const few = build({ prices: [...at('vero', 0, 100, ids.slice(1)), ...at('vero', 3, 90, ids.slice(1))] });
    expect(few.chains).toEqual([]);
    // enough today, too few then, though its prices go back that far
    const thin = build({ prices: [...at('vero', 0, 100, ids), ...at('vero', 3, 90, ids.slice(1))] });
    expect(thin.chains[0]).toMatchObject({ periods: [], noHistoryMonths: [6, 12] });
  });

  it('leaves a product with no price where it was bought out of the cost comparison only', () => {
    const ids = products(N);
    const { chains } = build({
      prices: [...at('tinex', 0, 90, ids), ...at('tinex', 3, 100, ids), ...at('vero', 0, 100, ids.slice(1))],
    });
    expect(chains.find((c) => c.name === 'tinex')?.periods[0]).toEqual({
      months: 3,
      changePct: -10,
      products: N,
      totalHere: (N - 1) * 90,
      totalUsual: (N - 1) * 100,
    });
  });
});
