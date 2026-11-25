import type { IPage } from '@smetka/shared-types';

/** Total rows for a page whose query selects `count(*) over () as total_count`.
 *  A page past the end comes back empty and so carries no count: then the
 *  first page is asked for its total (`firstPage`), so a pager whose last
 *  items were just settled can still step back. */
export const pageTotal = async (
  rows: Iterable<{ total_count: number | string }>,
  offset: number,
  firstPage: () => Promise<IPage<unknown>>,
): Promise<number> => {
  const [first] = [...rows];
  if (first) return Number(first.total_count);
  return offset > 0 ? (await firstPage()).total : 0;
};
