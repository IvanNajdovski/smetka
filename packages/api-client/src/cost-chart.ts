import type { ICostOverTime, ICostWeek } from '@smetka/shared-types';

// The "what these receipts cost over time" chart, worked out once for both
// apps; each draws it with its own SVG.

/** a change this small (a share of the cost) must not fill the chart's height */
const MIN_SPAN_SHARE = 0.1;
const Y_TICKS = 4;
const WEEKS_IN_MONTHS = [
  { months: 3, weeks: 13 },
  { months: 6, weeks: 26 },
] as const;

export interface ICostChartBox {
  width: number;
  height: number;
  pad: { top: number; right: number; bottom: number; left: number };
}

export interface ICostChartPoint {
  week: string;
  total: number;
  /** products with a price of that very week; the rest carry their nearest one */
  priced: number;
  x: number;
  y: number;
}

export interface ICostChart {
  points: ICostChartPoint[];
  /** the cost line */
  line: string;
  /** between the cost line and what was paid; clip it at `paidY` for the dearer and cheaper halves */
  area: string;
  paidY: number;
  yTicks: { value: number; y: number }[];
  /** the first week of each month, thinned to fit */
  xTicks: { week: string; x: number; anchor: 'start' | 'middle' | 'end' }[];
  /** the week the receipt is from, when it's in range */
  boughtIndex?: number;
  /** the paid label goes on the side of its line the cost isn't on at the right end */
  isPaidLabelAbove: boolean;
  hasDearer: boolean;
  hasCheaper: boolean;
  /** the last week against the first, in % */
  changePct: number;
}

/** Round steps that cover [min, max] in about `count` ticks. */
export const niceTicks = (min: number, max: number, count = Y_TICKS): number[] => {
  const [low, high] = max > min ? [min, max] : [min - 1, max + 1];
  const raw = (high - low) / count;
  const power = 10 ** Math.floor(Math.log10(raw));
  const step = ([1, 2, 2.5, 5, 10].find((m) => m * power >= raw * 0.999) ?? 10) * power;
  const first = Math.floor(low / step + 1e-9);
  const last = Math.ceil(high / step - 1e-9);
  return Array.from({ length: last - first + 1 }, (_, i) => Math.round((first + i) * step * 100) / 100);
};

/** The periods that show less than the whole history (costWeeksIn takes one week more than the period). */
export const costRanges = (weekCount: number): number[] =>
  WEEKS_IN_MONTHS.filter((r) => r.weeks + 1 < weekCount).map((r) => r.months);

/** The last `months` of weeks; all of them without one. */
export const costWeeksIn = (weeks: ICostWeek[], months?: number): ICostWeek[] => {
  const range = WEEKS_IN_MONTHS.find((r) => r.months === months);
  // one more than the period: the change is from its start to its end
  return range ? weeks.slice(-(range.weeks + 1)) : weeks;
};

/** The index of the point nearest to `x`. */
export const nearestPoint = (points: ICostChartPoint[], x: number): number => {
  if (points.length < 2) return 0;
  const first = points[0].x;
  const step = (points[points.length - 1].x - first) / (points.length - 1);
  return Math.max(0, Math.min(points.length - 1, Math.round((x - first) / step)));
};

/** Undefined with fewer than two weeks: nothing to draw. */
export const buildCostChart = (
  weeks: ICostWeek[],
  { paid, purchasedOn }: Pick<ICostOverTime, 'paid' | 'purchasedOn'>,
  { width, height, pad }: ICostChartBox,
): ICostChart | undefined => {
  if (weeks.length < 2) return undefined;
  const plotW = width - pad.left - pad.right;
  const plotH = height - pad.top - pad.bottom;
  const values = [...weeks.map((w) => w.total), paid];
  const low = Math.min(...values);
  const high = Math.max(...values);
  const spare = Math.max(0, high * MIN_SPAN_SHARE - (high - low)) / 2;
  const ticks = niceTicks(Math.max(0, low - spare), high + spare);
  const yMin = ticks[0];
  const yMax = ticks[ticks.length - 1];
  const round = (n: number) => Math.round(n * 10) / 10;
  const yOf = (value: number) => round(pad.top + (1 - (value - yMin) / (yMax - yMin)) * plotH);
  const points = weeks.map((w, i) => ({
    week: w.week,
    total: w.total,
    priced: w.priced,
    x: round(pad.left + (i / (weeks.length - 1)) * plotW),
    y: yOf(w.total),
  }));
  const last = points[points.length - 1];
  const paidY = yOf(paid);
  const line = points.map((p, i) => `${i === 0 ? 'M' : 'L'}${p.x},${p.y}`).join(' ');

  const months = points.filter((p, i) => i > 0 && p.week.slice(0, 7) !== points[i - 1].week.slice(0, 7));
  // the first week is labelled only when its month has the room before the next
  const starts = !months.length || months[0].x - points[0].x >= 40 ? [points[0], ...months] : months;
  const every = Math.max(1, Math.ceil(starts.length / Math.max(2, Math.floor(plotW / 56))));

  const boughtIndex = purchasedOn
    ? weeks.findIndex((w) => {
        const days = (Date.parse(purchasedOn) - Date.parse(w.week)) / 86_400_000;
        return days >= 0 && days < 7;
      })
    : -1;
  const first = weeks[0].total;
  // the cost near the right end, where the paid label sits
  const tail = points.slice(-Math.ceil(points.length / 4));
  const tailY = tail.reduce((sum, p) => sum + p.y, 0) / tail.length;

  return {
    points,
    line,
    area: `${line} L${last.x},${paidY} L${points[0].x},${paidY} Z`,
    paidY,
    yTicks: ticks.map((value) => ({ value, y: yOf(value) })),
    xTicks: starts
      .filter((_, i) => i % every === 0)
      .map((p) => ({
        week: p.week,
        x: p.x,
        anchor: p.x - pad.left < 12 ? 'start' : width - pad.right - p.x < 12 ? 'end' : 'middle',
      })),
    ...(boughtIndex >= 0 ? { boughtIndex } : {}),
    isPaidLabelAbove: tailY >= paidY,
    hasDearer: weeks.some((w) => w.total > paid),
    hasCheaper: weeks.some((w) => w.total < paid),
    changePct: first > 0 ? Math.round(((last.total - first) / first) * 1000) / 10 : 0,
  };
};
