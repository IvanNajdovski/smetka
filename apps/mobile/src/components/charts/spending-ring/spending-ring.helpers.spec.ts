import { describe, expect, it } from 'vitest';

import { buildSpendingSlices, formatShare, OTHER_ID, ringPath, restParts, ringPosition, sliceAt, sliceSpan } from './spending-ring.helpers';

const part = (id: string, amount: number, isNeutral?: boolean) => ({ id, label: id, amount, isNeutral });

describe('buildSpendingSlices', () => {
  it('orders by amount, colors in a fixed order, shares add up to 1', () => {
    const slices = buildSpendingSlices([part('a', 100), part('b', 300), part('none', 0)], 'Other');
    expect(slices.map((s) => [s.id, s.token, s.share])).toEqual([['b', 'chart-1', 0.75], ['a', 'chart-2', 0.25]]);
  });

  it('adds up the parts past the sixth, and keeps the neutral one last however big', () => {
    const slices = buildSpendingSlices([part('?', 900, true), ...[8, 7, 6, 5, 4, 3, 2, 1].map((n) => part(`p${n}`, n))], 'Other');
    expect(slices.map((s) => s.id)).toEqual(['p8', 'p7', 'p6', 'p5', 'p4', 'p3', OTHER_ID, '?']);
    expect(slices[6]).toMatchObject({ amount: 3, label: 'Other', token: 'slate' });
    expect(slices.reduce((sum, s) => sum + s.share, 0)).toBeCloseTo(1);
  });

  it('is empty with nothing spent', () => expect(buildSpendingSlices([part('a', 0)], 'Other')).toEqual([]));
});

it('never rounds a part down to 0%', () => {
  expect([0.234, 0.004, 0, 1].map(formatShare)).toEqual(['23%', '<1%', '0%', '100%']);
});

describe('ringPosition', () => {
  const at = (x: number, y: number) => ringPosition(x, y, 200, 20, 40);

  it('runs clockwise from the top middle', () => {
    expect(at(100, 10)).toBeCloseTo(0);
    expect(at(190, 100)).toBeCloseTo(0.25);
    expect(at(100, 190)).toBeCloseTo(0.5);
    expect(at(10, 100)).toBeCloseTo(0.75);
  });

  it('follows the corners', () => {
    expect(at(178, 22)).toBeCloseTo(0.125, 2);
    expect(at(22, 22)).toBeCloseTo(0.875, 2);
  });

  it('is nothing in the middle', () => expect(at(100, 100)).toBeUndefined());

  it('matches the drawn outline’s length', () => {
    // sides of 180 with corners of 40
    expect(ringPath(200, 20, 40).length).toBeCloseTo(4 * 100 + 2 * Math.PI * 40);
  });
});

it('finds the slice at a position', () => {
  const slices = buildSpendingSlices([part('a', 50), part('b', 30), part('c', 20)], 'Other');
  expect([0, 0.49, 0.5, 0.79, 0.999].map((p) => sliceAt(slices, p)?.id)).toEqual(['a', 'a', 'b', 'b', 'c']);
});

it('knows the stretch a slice covers', () => {
  const slices = buildSpendingSlices([part('a', 50), part('b', 30), part('c', 20)], 'Other');
  expect(sliceSpan(slices, 'b')).toEqual({ start: 0.5, share: 0.3 });
  expect(sliceSpan(slices, 'x')).toBeUndefined();
});

it('opens "other" on the parts it adds up', () => {
  const parts = [...'abcdefgh'].map((id, i) => part(id, 80 - i));
  const slices = buildSpendingSlices(restParts([...parts, { ...part('n', 5), isNeutral: true }], 1), 'Other');
  expect(slices.map((s) => s.id)).toEqual(['g', 'h']);
  expect(slices[0].token).toBe('chart-1');
});
