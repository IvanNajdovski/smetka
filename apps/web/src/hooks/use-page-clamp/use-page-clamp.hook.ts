import { useEffect } from 'react';

// A queue page whose last items were just settled comes back empty while
// rows remain on earlier pages: step to the new last page. The API pages in
// SQL and sends `total`; this only moves the page number.
export const usePageClamp = (
  page: number,
  pageSize: number,
  total: number | undefined,
  setPage: (page: number) => void,
) => {
  useEffect(() => {
    if (total === undefined || page === 0) return;
    const last = Math.max(0, Math.ceil(total / pageSize) - 1);
    if (page > last) setPage(last);
  }, [page, pageSize, total, setPage]);
};
