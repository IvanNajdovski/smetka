import type { TPageItem } from './pagination.types';

// Zero-based page numbers to show: the first, the last, and one either side
// of the current page, with a gap wherever numbers are skipped.
// pageItems(5, 20) -> [0, 'gap', 4, 5, 6, 'gap', 19]
export const pageItems = (page: number, pageCount: number): TPageItem[] => {
  const shown = new Set([0, pageCount - 1, page - 1, page, page + 1].filter((p) => p >= 0 && p < pageCount));
  const sorted = [...shown].sort((a, b) => a - b);
  const items: TPageItem[] = [];
  sorted.forEach((p, i) => {
    if (i > 0 && p - sorted[i - 1] > 1) items.push('gap');
    items.push(p);
  });
  return items;
};
