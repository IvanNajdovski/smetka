// a "nice" axis: round steps that cover [min, max] in about `count` ticks
export const niceTicks = (min: number, max: number, count: number): number[] => {
  if (max <= min) {
    const pad = Math.max(1, Math.abs(max) * 0.05);
    min -= pad;
    max += pad;
  }
  const raw = (max - min) / count;
  const power = 10 ** Math.floor(Math.log10(raw));
  const step = [1, 2, 2.5, 5, 10].map((m) => m * power).find((s) => s >= raw) ?? raw;
  const start = Math.floor(min / step) * step;
  const ticks: number[] = [];
  for (let v = start; v <= max + step * 0.001; v += step) ticks.push(Math.round(v * 100) / 100);
  if (ticks[ticks.length - 1] < max) ticks.push(Math.round((ticks[ticks.length - 1] + step) * 100) / 100);
  return ticks;
};

/** the week index nearest to an x position in the plot */
export const nearestIndex = (x: number, left: number, width: number, count: number): number =>
  count <= 1 ? 0 : Math.max(0, Math.min(count - 1, Math.round(((x - left) / width) * (count - 1))));
