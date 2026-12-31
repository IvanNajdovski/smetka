import type { IRingSpan, ISpendingPart, ISpendingSlice } from './spending-ring.types';

/** the parts drawn in their own color; the rest become "other" */
const MAX_SLICES = 6;

export const OTHER_ID = 'other';

/** Dearest first with its color, the ones past the sixth added up as "other"; neutral parts (not sorted yet) last. */
export const buildSpendingSlices = (parts: ISpendingPart[], otherLabel: string): ISpendingSlice[] => {
  const shown = parts.filter((p) => p.amount > 0);
  const total = shown.reduce((sum, p) => sum + p.amount, 0);
  const named = shown.filter((p) => !p.isNeutral).sort((a, b) => b.amount - a.amount);
  const rest = named.slice(MAX_SLICES);
  const slice = (part: ISpendingPart, token: ISpendingSlice['token']): ISpendingSlice => ({ ...part, token, share: part.amount / total });
  return [
    ...named.slice(0, MAX_SLICES).map((p, i) => slice(p, `chart-${i + 1}` as ISpendingSlice['token'])),
    ...(rest.length ? [slice({ id: OTHER_ID, label: otherLabel, amount: rest.reduce((sum, p) => sum + p.amount, 0) }, 'slate')] : []),
    ...shown.filter((p) => p.isNeutral).map((p) => slice(p, 'line')),
  ];
};

/** What "other" holds: the parts past the sixth, or past the twelfth inside that one's own "other". */
export const restParts = (parts: ISpendingPart[], level: number): ISpendingPart[] =>
  level === 0
    ? parts
    : parts
        .filter((p) => !p.isNeutral && p.amount > 0)
        .sort((a, b) => b.amount - a.amount)
        .slice(level * MAX_SLICES);

/** 0.234 -> "23%"; a part too small to round up is "<1%", never 0% */
export const formatShare = (share: number): string => (share > 0 && share < 0.005 ? '<1%' : `${Math.round(share * 100)}%`);

/** a rounded square's outline, clockwise from the middle of its top side */
export const ringPath = (size: number, stroke: number, radius: number) => {
  const a = stroke / 2;
  const b = size - a;
  const r = radius;
  const d = [
    `M${size / 2} ${a}`, `H${b - r}`, `A${r} ${r} 0 0 1 ${b} ${a + r}`, `V${b - r}`, `A${r} ${r} 0 0 1 ${b - r} ${b}`,
    `H${a + r}`, `A${r} ${r} 0 0 1 ${a} ${b - r}`, `V${a + r}`, `A${r} ${r} 0 0 1 ${a + r} ${a}`, 'Z',
  ].join(' ');
  return { d, length: 4 * (b - a - 2 * r) + 2 * Math.PI * r };
};

/** the outline's point at `at` (0 to 1, clockwise from the middle of the top side) */
const ringPoint = (at: number, size: number, stroke: number, radius: number): { x: number; y: number } => {
  const half = (size - stroke) / 2;
  const edge = half - radius;
  const quarter = 2 * edge + (Math.PI / 2) * radius;
  // each quarter turn runs from the middle of a side, round a corner, to the middle of the next
  const turns = Math.floor(at * 4) % 4;
  const along = (at * 4 - Math.floor(at * 4)) * quarter;
  const angle = Math.min(Math.max(0, along - edge) / radius, Math.PI / 2);
  let x = Math.min(along, edge) + Math.sin(angle) * radius;
  let y = -edge - Math.cos(angle) * radius + Math.max(0, along - edge - (Math.PI / 2) * radius);
  for (let i = 0; i < turns; i += 1) [x, y] = [-y, x];
  return { x: x + size / 2, y: y + size / 2 };
};

const TOUCH_STEPS = 360;

/** how far round the outline a touch lies; undefined in the empty middle */
export const ringPosition = (x: number, y: number, size: number, stroke: number, radius: number): number | undefined => {
  let nearest = 0;
  let distance = Infinity;
  for (let i = 0; i < TOUCH_STEPS; i += 1) {
    const point = ringPoint(i / TOUCH_STEPS, size, stroke, radius);
    const d = Math.hypot(point.x - x, point.y - y);
    if (d < distance) [nearest, distance] = [i / TOUCH_STEPS, d];
  }
  // a finger is wider than the ring
  return distance <= stroke * 1.25 ? nearest : undefined;
};

/** the slice at a position round the ring */
export const sliceAt = (slices: ISpendingSlice[], position: number): ISpendingSlice | undefined => {
  let end = 0;
  return slices.find((s) => (end += s.share) > position) ?? slices[slices.length - 1];
};

/** where a slice sits on the ring */
export const sliceSpan = (slices: ISpendingSlice[], id: string): IRingSpan | undefined => {
  const index = slices.findIndex((s) => s.id === id);
  return index < 0
    ? undefined
    : { start: slices.slice(0, index).reduce((sum, s) => sum + s.share, 0), share: slices[index].share };
};
