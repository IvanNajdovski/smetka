import type { ICostOverTime } from '@smetka/shared-types';

export interface IBuildCostWeeksInput {
  /** every week's Monday, oldest first */
  weekStarts: string[];
  /** matched lines by gold product (g) and chain (c): quantity and what was paid */
  basket: { g: string; c: string; q: number; paid: number }[];
  /** a line's median price in a week, where one is known */
  observed: { g: string; c: string; w: string; price: number }[];
  /** what was paid for the whole basket (unmatched lines included) */
  paid: number;
  purchasedOn?: string;
}

const round = (n: number) => Math.round(n * 100) / 100;

/**
 * The basket week by week: each matched line at qty × that week's price,
 * else the nearest known week's (later weeks first, then earlier), else
 * what was paid; unmatched lines always at what was paid. Leading weeks
 * and trailing weeks with no price for any line (outside the price history,
 * e.g. this week before its lists are in) are dropped.
 */
export function buildCostWeeks({ weekStarts, basket, observed, paid, purchasedOn }: IBuildCostWeeksInput): ICostOverTime {
  const matchedPaid = basket.reduce((sum, b) => sum + Number(b.paid), 0);
  const unmatched = paid - matchedPaid;
  const byLine = new Map<string, Map<string, number>>();
  for (const o of observed) {
    const key = `${o.g}|${o.c}`;
    const prices = byLine.get(key) ?? new Map<string, number>();
    prices.set(o.w, Number(o.price));
    byLine.set(key, prices);
  }

  // each line's price per week, gaps filled from the previous known week,
  // and weeks before its first price from that first one
  const filled = basket.map((b) => {
    const known = byLine.get(`${b.g}|${b.c}`);
    const series: (number | undefined)[] = weekStarts.map((w) => known?.get(w));
    const first = series.find((p) => p !== undefined);
    let last = first;
    return {
      line: b,
      series,
      prices: series.map((p) => {
        if (p !== undefined) last = p;
        return last;
      }),
    };
  });

  const weeks = weekStarts.map((week, i) => {
    let total = unmatched;
    let priced = 0;
    for (const { line, series, prices } of filled) {
      if (series[i] !== undefined) priced += 1;
      total += prices[i] !== undefined ? Number(line.q) * (prices[i] as number) : Number(line.paid);
    }
    return { week, total: round(total), priced };
  });
  const start = weeks.findIndex((w) => w.priced > 0);
  const end = weeks.findLastIndex((w) => w.priced > 0);

  return {
    weeks: start === -1 ? [] : weeks.slice(start, end + 1),
    paid: round(paid),
    lines: basket.length,
    ...(purchasedOn ? { purchasedOn } : {}),
  };
}
