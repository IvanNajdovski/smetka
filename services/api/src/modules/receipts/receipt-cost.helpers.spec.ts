import { describe, expect, it } from 'vitest';

import { buildCostWeeks } from './receipt-cost.helpers.js';

const weekStarts = ['2026-10-05', '2026-10-12', '2026-10-19', '2026-10-26', '2026-11-02'];

describe('buildCostWeeks', () => {
  it('prices each line by week, carries gaps, and counts unmatched lines at what was paid', () => {
    const result = buildCostWeeks({
      weekStarts,
      basket: [
        { g: 'milk', c: 'vero', q: 2, paid: 100 },
        { g: 'bread', c: 'vero', q: 1, paid: 30 },
      ],
      observed: [
        { g: 'milk', c: 'vero', w: '2026-10-12', price: 50 },
        { g: 'milk', c: 'vero', w: '2026-10-26', price: 60 },
      ],
      paid: 150, // 20 den of unmatched lines
    });
    // the first and last weeks have no price for anything: left out
    expect(result.weeks.map((w) => w.week)).toEqual(['2026-10-12', '2026-10-19', '2026-10-26']);
    // milk 2 × 50, bread never priced (30 paid), unmatched 20
    expect(result.weeks[0]).toEqual({ week: '2026-10-12', total: 150, priced: 1 });
    // a gap carries the last known price
    expect(result.weeks[1]).toEqual({ week: '2026-10-19', total: 150, priced: 0 });
    expect(result.weeks[2]).toEqual({ week: '2026-10-26', total: 170, priced: 1 });
    expect(result.lines).toBe(2);
    expect(result.paid).toBe(150);
  });

  it('is empty when no line was ever priced', () => {
    const result = buildCostWeeks({ weekStarts, basket: [{ g: 'x', c: 'y', q: 1, paid: 10 }], observed: [], paid: 10 });
    expect(result.weeks).toEqual([]);
  });
});
