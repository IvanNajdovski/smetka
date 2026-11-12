/** `ids` with the one at `index` moved by `step` (-1 left, +1 right). */
export const moveId = (ids: string[], index: number, step: -1 | 1): string[] => {
  const target = index + step;
  if (target < 0 || target >= ids.length) return ids;
  const next = [...ids];
  [next[index], next[target]] = [next[target], next[index]];
  return next;
};

/** `ids` with the one at `index` first, the others in their order. */
export const toFront = (ids: string[], index: number): string[] => [
  ids[index],
  ...ids.filter((_, i) => i !== index),
];
