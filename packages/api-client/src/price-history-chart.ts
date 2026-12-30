import type { ILandingChainRef, IProductPriceHistory } from '@smetka/shared-types';

import { niceTicks, type ICostChartBox } from './cost-chart';

// The product page's price graph, worked out once for both apps; each draws
// it with its own SVG.

const DAY_MS = 86_400_000;
/** a change this small (a share of the price) must not fill the graph's height */
const MIN_SPAN_SHARE = 0.1;
/** fewer days than this say nothing about a price over time */
export const PRICE_HISTORY_MIN_DAYS = 14;

const dayNumber = (day: string) => Math.round(Date.parse(day) / DAY_MS);
const dayText = (n: number) => new Date(n * DAY_MS).toISOString().slice(0, 10);

export interface IPriceHistoryPoint {
  day: string;
  x: number;
  /** the picked line's price, and the chains that have it; none on a day without a price */
  price?: number;
  y?: number;
  chains: ILandingChainRef[];
  /** the lowest price at any chain that day */
  lowest?: number;
}

export interface IPriceHistoryChart {
  points: IPriceHistoryPoint[];
  /** the picked line, in steps: a price holds until the day it changes */
  line: string;
  /** the lowest price at any chain, drawn behind one chain's line */
  lowestLine?: string;
  low: { price: number; day: string };
  high: { price: number; day: string };
  yTicks: { value: number; y: number }[];
  /** the first day of each month, thinned to fit */
  xTicks: { day: string; x: number; anchor: 'start' | 'middle' | 'end' }[];
}

/** One chain's line, or without `chainId` the lowest price at any chain.
 *  Undefined when there is too little to draw. */
export const buildPriceHistoryChart = (
  { day, chains }: IProductPriceHistory,
  chainId: string | undefined,
  { width, height, pad }: ICostChartBox,
): IPriceHistoryChart | undefined => {
  const starts = chains.flatMap((c) => c.steps.map((s) => dayNumber(s.from)));
  if (!day || starts.length === 0) return undefined;
  const first = Math.min(...starts);
  const count = dayNumber(day) - first + 1;
  if (count < PRICE_HISTORY_MIN_DAYS) return undefined;

  const lowest: { price: number; chains: ILandingChainRef[] }[] = [];
  const own: number[] = [];
  for (const { chain, steps } of chains) {
    for (const s of steps) {
      for (let i = dayNumber(s.from) - first; i <= Math.min(dayNumber(s.to) - first, count - 1); i++) {
        if (chain.id === chainId) own[i] = s.price;
        const at = lowest[i];
        if (!at || s.price < at.price) lowest[i] = { price: s.price, chains: [chain] };
        else if (s.price === at.price) at.chains.push(chain);
      }
    }
  }
  const picked = chains.find((c) => c.chain.id === chainId)?.chain;
  const priceAt = (i: number): number | undefined => (picked ? own[i] : lowest[i]?.price);

  // a chain's line shares the scale with the lowest one behind it
  const shown = [...lowest.flatMap((l) => (l ? [l.price] : [])), ...own.filter((p) => p !== undefined)];
  const min = Math.min(...shown);
  const max = Math.max(...shown);
  const spare = Math.max(0, max * MIN_SPAN_SHARE - (max - min)) / 2;
  const ticks = niceTicks(Math.max(0, min - spare), max + spare);
  const yMin = ticks[0];
  const yMax = ticks[ticks.length - 1];
  const round = (n: number) => Math.round(n * 10) / 10;
  const plotW = width - pad.left - pad.right;
  const yOf = (price: number) => round(pad.top + (1 - (price - yMin) / (yMax - yMin)) * (height - pad.top - pad.bottom));
  const xOf = (i: number) => round(pad.left + (i / (count - 1)) * plotW);

  const stepLine = (at: (i: number) => number | undefined): string => {
    const out: string[] = [];
    let last: number | undefined;
    for (let i = 0; i < count; i++) {
      const price = at(i);
      if (price === undefined) {
        // the days before a gap end where they end
        if (last !== undefined) out.push(`H${xOf(i - 1)}`);
      } else if (last === undefined) out.push(`M${xOf(i)},${yOf(price)}`);
      else if (price !== last) out.push(`H${xOf(i)}`, `V${yOf(price)}`);
      last = price;
    }
    if (last !== undefined) out.push(`H${xOf(count - 1)}`);
    return out.join(' ');
  };

  const points = Array.from({ length: count }, (_, i): IPriceHistoryPoint => {
    const price = priceAt(i);
    return {
      day: dayText(first + i),
      x: xOf(i),
      ...(price !== undefined ? { price, y: yOf(price) } : {}),
      chains: picked ? (price !== undefined ? [picked] : []) : (lowest[i]?.chains ?? []),
      ...(lowest[i] ? { lowest: lowest[i].price } : {}),
    };
  });
  // the latest day at each end of the range
  let low: { price: number; day: string } | undefined;
  let high: { price: number; day: string } | undefined;
  for (const p of points) {
    if (p.price === undefined) continue;
    if (!low || p.price <= low.price) low = { price: p.price, day: p.day };
    if (!high || p.price >= high.price) high = { price: p.price, day: p.day };
  }
  if (!low || !high) return undefined;

  const months = points.filter((p, i) => i > 0 && p.day.slice(8) === '01');
  // the first day is labelled only when its month has the room before the next
  const labels = !months.length || months[0].x - points[0].x >= 40 ? [points[0], ...months] : months;
  const every = Math.max(1, Math.ceil(labels.length / Math.max(2, Math.floor(plotW / 56))));

  return {
    points,
    line: stepLine(priceAt),
    ...(picked ? { lowestLine: stepLine((i) => lowest[i]?.price) } : {}),
    low,
    high,
    yTicks: ticks.map((value) => ({ value, y: yOf(value) })),
    xTicks: labels
      .filter((_, i) => i % every === 0)
      .map((p) => ({
        day: p.day,
        x: p.x,
        anchor: p.x - pad.left < 12 ? 'start' : width - pad.right - p.x < 12 ? 'end' : 'middle',
      })),
  };
};
