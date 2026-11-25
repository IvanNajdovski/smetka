import { describe, expect, it } from 'vitest';

import { logoNeedsDarkPlate } from './logo-tone.helpers.js';

const SIZE = 10;
type TPaint = (x: number, y: number) => [number, number, number, number];

const image = (paint: TPaint): Uint8Array => {
  const data = new Uint8Array(SIZE * SIZE * 4);
  for (let y = 0; y < SIZE; y++) {
    for (let x = 0; x < SIZE; x++) data.set(paint(x, y), (y * SIZE + x) * 4);
  }
  return data;
};
const inner = (x: number, y: number) => x > 2 && x < 7 && y > 2 && y < 7;
const CLEAR: [number, number, number, number] = [0, 0, 0, 0];

describe('logoNeedsDarkPlate', () => {
  it.each([
    ['white ink on transparency (Nescafé)', image((x, y) => (inner(x, y) ? [255, 255, 255, 255] : CLEAR)), true],
    ['black ink on transparency', image((x, y) => (inner(x, y) ? [20, 20, 20, 255] : CLEAR)), false],
    ['red ink on transparency: reads on both', image((x, y) => (inner(x, y) ? [220, 30, 30, 255] : CLEAR)), false],
    ['white logo on its own dark background', image((x, y) => (inner(x, y) ? [255, 255, 255, 255] : [30, 30, 30, 255])), false],
    ['fully transparent', image(() => CLEAR), false],
  ])('%s', (_name, data, expected) => {
    expect(logoNeedsDarkPlate(data, SIZE, SIZE)).toBe(expected);
  });
});
