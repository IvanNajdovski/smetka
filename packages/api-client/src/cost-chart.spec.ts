import { describe, expect, it } from 'vitest';

import { buildCostChart, costRanges, costWeeksIn, nearestPoint, niceTicks } from './cost-chart';

const BOX = { width: 640, height: 220, pad: { top: 10, right: 10, bottom: 30, left: 60 } };

/** weekly Mondays from 2026-09-07 */
const weeksOf = (totals: number[]) =>
  totals.map((total, i) => ({
    week: new Date(Date.UTC(2026, 8, 7 + i * 7)).toISOString().slice(0, 10),
    total,
    priced: 1,
  }));

describe('niceTicks', () => {
  it('covers the range with round, even steps', () => {
    for (const [min, max] of [[1180, 1265], [0, 7], [99.5, 101.2], [12000, 48000], [50, 50]]) {
      const ticks = niceTicks(min, max);
      expect(ticks[0]).toBeLessThanOrEqual(min);
      expect(ticks[ticks.length - 1]).toBeGreaterThanOrEqual(max);
      expect(ticks.length).toBeGreaterThan(1);
      expect(ticks.length).toBeLessThanOrEqual(6);
    }
    expect(niceTicks(0, 400)).toEqual([0, 100, 200, 300, 400]);
  });
});

describe('costRanges', () => {
  it('offers only periods shorter than the history', () => {
    expect(costRanges(10)).toEqual([]);
    // 3 months is 14 weeks, 6 months 27: with just those it would repeat All
    expect(costRanges(14)).toEqual([]);
    expect(costRanges(15)).toEqual([3]);
    expect(costRanges(27)).toEqual([3]);
    expect(costRanges(28)).toEqual([3, 6]);
    expect(costRanges(20)).toEqual([3]);
    expect(costRanges(52)).toEqual([3, 6]);
  });

  it('cuts to the period, start included', () => {
    const weeks = weeksOf(Array.from({ length: 40 }, (_, i) => i));
    expect(costWeeksIn(weeks, 3)).toHaveLength(14);
    expect(costWeeksIn(weeks, 3)[13]).toBe(weeks[39]);
    expect(costWeeksIn(weeks)).toBe(weeks);
  });
});

describe('buildCostChart', () => {
  it('needs two weeks', () => {
    expect(buildCostChart(weeksOf([100]), { paid: 100 }, BOX)).toBeUndefined();
  });

  it('keeps a tiny change small', () => {
    const chart = buildCostChart(weeksOf([1000, 1001, 1000]), { paid: 1000 }, BOX)!;
    expect(Math.abs(chart.points[0].y - chart.points[1].y)).toBeLessThan(5);
  });

  it('draws a flat zero without dividing by nothing', () => {
    const chart = buildCostChart(weeksOf([0, 0]), { paid: 0 }, BOX)!;
    expect(chart.line).not.toContain('NaN');
    expect(chart.changePct).toBe(0);
  });

  it('knows which side of the paid line the cost is on', () => {
    const up = buildCostChart(weeksOf([100, 110, 120]), { paid: 100 }, BOX)!;
    expect(up).toMatchObject({ hasDearer: true, hasCheaper: false, isPaidLabelAbove: false, changePct: 20 });
    const down = buildCostChart(weeksOf([100, 90, 80]), { paid: 100 }, BOX)!;
    expect(down).toMatchObject({ hasDearer: false, hasCheaper: true, isPaidLabelAbove: true, changePct: -20 });
  });

  it('marks the purchase week only when it is in range', () => {
    const weeks = weeksOf([100, 100, 100]);
    expect(buildCostChart(weeks, { paid: 100, purchasedOn: '2026-09-20' }, BOX)!.boughtIndex).toBe(1);
    expect(buildCostChart(weeks, { paid: 100, purchasedOn: '2026-09-06' }, BOX)!.boughtIndex).toBeUndefined();
    // a week later than the last one: not drawn on it
    expect(buildCostChart(weeks, { paid: 100, purchasedOn: '2026-09-28' }, BOX)!.boughtIndex).toBeUndefined();
  });

  it('thins the months to what fits', () => {
    const chart = buildCostChart(weeksOf(Array.from({ length: 52 }, () => 100)), { paid: 100 }, { ...BOX, width: 300 })!;
    const xs = chart.xTicks.map((t) => t.x);
    for (let i = 1; i < xs.length; i++) expect(xs[i] - xs[i - 1]).toBeGreaterThan(30);
  });

  it('finds the week under a pointer', () => {
    const { points } = buildCostChart(weeksOf([1, 2, 3]), { paid: 1 }, BOX)!;
    expect(nearestPoint(points, -50)).toBe(0);
    expect(nearestPoint(points, points[1].x + 5)).toBe(1);
    expect(nearestPoint(points, 9999)).toBe(2);
  });
});
