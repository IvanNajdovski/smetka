/** the ids once each, in parts of at most `size` */
export const inBatches = (ids: readonly string[], size: number): string[][] => {
  const unique = [...new Set(ids)];
  return Array.from({ length: Math.ceil(unique.length / size) }, (_, i) => unique.slice(i * size, (i + 1) * size));
};
