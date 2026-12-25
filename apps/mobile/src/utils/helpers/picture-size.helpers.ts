// Gemini read every line of the test receipts at 2000 px on the long side
// (2026-12-03); much larger only makes the upload slow
const TARGET_LONG_SIDE = 2000;
const MIN_LONG_SIDE = 1600;
const MAX_LONG_SIDE = 3300;

/**
 * The camera's picture size ("1920x1080") closest to what the receipt read
 * needs, the larger picture on a tie. Undefined when none fits (iOS also
 * lists presets such as "Photo", which say nothing about their size).
 */
export const pickReceiptPictureSize = (sizes: string[]): string | undefined =>
  sizes
    .flatMap((size) => {
      const match = /^(\d+)x(\d+)$/.exec(size);
      if (!match) return [];
      const [width, height] = [Number(match[1]), Number(match[2])];
      return [{ size, longSide: Math.max(width, height), area: width * height }];
    })
    .filter(({ longSide }) => longSide >= MIN_LONG_SIDE && longSide <= MAX_LONG_SIDE)
    .sort(
      (a, b) =>
        Math.abs(a.longSide - TARGET_LONG_SIDE) - Math.abs(b.longSide - TARGET_LONG_SIDE) || b.area - a.area,
    )[0]?.size;
