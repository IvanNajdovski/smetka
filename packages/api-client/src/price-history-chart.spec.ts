import { describe, expect, it } from 'vitest';

import type { IProductPriceHistory } from '@smetka/shared-types';

import { buildPriceHistoryChart } from './price-history-chart';

const BOX = { width: 320, height: 200, pad: { top: 10, right: 10, bottom: 20, left: 10 } };
const chain = (id: string) => ({ id, slug: id, name: id.toUpperCase() });
const history: IProductPriceHistory = {
  day: '2026-12-30',
  chains: [
    { chain: chain('vero'), steps: [{ price: 60, from: '2026-12-01', to: '2026-12-10' }, { price: 80, from: '2026-12-11', to: '2026-12-30' }] },
    { chain: chain('kam'), steps: [{ price: 70, from: '2026-12-01', to: '2026-12-15' }, { price: 75, from: '2026-12-26', to: '2026-12-30' }] },
  ],
};

describe('buildPriceHistoryChart', () => {
  it('draws the lowest price at any chain, and says whose it is', () => {
    const chart = buildPriceHistoryChart(history, undefined, BOX);
    expect(chart?.points).toHaveLength(30);
    const at = (day: string) => chart?.points.find((p) => p.day === day);
    expect(at('2026-12-10')).toMatchObject({ price: 60, chains: [{ id: 'vero' }] });
    expect(at('2026-12-11')).toMatchObject({ price: 70, chains: [{ id: 'kam' }] });
    expect(at('2026-12-20')).toMatchObject({ price: 80, chains: [{ id: 'vero' }] });
    expect(chart).toMatchObject({ low: { price: 60, day: '2026-12-10' }, high: { price: 80, day: '2026-12-25' } });
    expect(chart?.lowestLine).toBeUndefined();
  });

  it("breaks one chain's line where it has no price", () => {
    const chart = buildPriceHistoryChart(history, 'kam', BOX);
    expect(chart?.line.match(/M/g)).toHaveLength(2);
    expect(chart?.points.find((p) => p.day === '2026-12-20')).toMatchObject({ chains: [], lowest: 80 });
    expect(chart?.points.find((p) => p.day === '2026-12-20')?.price).toBeUndefined();
    expect(chart).toMatchObject({ low: { price: 70 }, high: { price: 75, day: '2026-12-30' } });
    expect(chart?.lowestLine).toBeTruthy();
  });

  it('names both chains at the same price', () => {
    const same = { day: '2026-12-30', chains: ['a', 'b'].map((id) => ({ chain: chain(id), steps: [{ price: 50, from: '2026-12-01', to: '2026-12-30' }] })) };
    expect(buildPriceHistoryChart(same, undefined, BOX)?.points[0].chains.map((c) => c.id)).toEqual(['a', 'b']);
  });

  it('draws nothing without two weeks of prices', () => {
    expect(buildPriceHistoryChart({ day: '2026-12-30', chains: [] }, undefined, BOX)).toBeUndefined();
    const short = { day: '2026-12-30', chains: [{ chain: chain('a'), steps: [{ price: 50, from: '2026-12-20', to: '2026-12-30' }] }] };
    expect(buildPriceHistoryChart(short, undefined, BOX)).toBeUndefined();
  });
});
