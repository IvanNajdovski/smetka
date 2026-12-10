'use client';

import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import { useCallback, useEffect, useMemo, useState } from 'react';

import { useDebounce } from '@/hooks/use-debounce/use-debounce.hook';

/** an admin data list's search, quick filters, page and any extra keys
 *  (a chain select), kept in the URL query (`q`, `f`, `page`, …) so a
 *  filtered view can be bookmarked or shared and Back returns to it. The
 *  search box updates every keystroke; the URL (and so the query) follows
 *  300 ms later. Needs a Suspense boundary above it (useSearchParams). */
export const useAdminListParams = () => {
  const router = useRouter();
  const pathname = usePathname();
  const params = useSearchParams();

  const urlSearch = params.get('q') ?? '';
  const [search, setSearch] = useState(urlSearch);
  const debouncedSearch = useDebounce(search, 300);

  // Back/Forward bring the URL's search back to the box. Only those: our
  // own debounced write lands while the box may already hold more letters,
  // and copying it back would drop them (the box lost its last letter).
  useEffect(() => {
    const onPop = () => setSearch(new URLSearchParams(window.location.search).get('q') ?? '');
    window.addEventListener('popstate', onPop);
    return () => window.removeEventListener('popstate', onPop);
  }, []);

  const filters = useMemo(() => new Set((params.get('f') ?? '').split(',').filter(Boolean)), [params]);
  const page = Math.max(0, Number(params.get('page') ?? '1') - 1) || 0;

  const update = useCallback(
    (changes: Record<string, string | undefined>, resetPage = true) => {
      const next = new URLSearchParams(params.toString());
      for (const [key, value] of Object.entries(changes)) {
        if (value) next.set(key, value);
        else next.delete(key);
      }
      if (resetPage && !('page' in changes)) next.delete('page');
      const qs = next.toString();
      router.replace(qs ? `${pathname}?${qs}` : pathname, { scroll: false });
    },
    [params, pathname, router],
  );

  // the debounced search reaches the URL
  useEffect(() => {
    if (debouncedSearch.trim() !== urlSearch) update({ q: debouncedSearch.trim() || undefined });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [debouncedSearch]);

  const toggleFilter = (key: string, on: boolean) => {
    const next = new Set(filters);
    if (on) next.add(key);
    else next.delete(key);
    update({ f: [...next].join(',') || undefined });
  };

  return {
    /** the box's text */
    search,
    setSearch,
    /** what the list query searches for (the URL's) */
    query: urlSearch || undefined,
    filters,
    filter: [...filters].join(',') || undefined,
    toggleFilter,
    page,
    setPage: (next: number) => {
      update({ page: next > 0 ? String(next + 1) : undefined }, false);
      window.scrollTo({ top: 0 });
    },
    get: (key: string) => params.get(key) ?? undefined,
    set: (key: string, value: string | undefined) => update({ [key]: value }),
    /** several keys at once; `resetPage` false keeps the page */
    update,
    /** a clean query with only these keys (To review switching tabs) */
    replaceAll: (values: Record<string, string | undefined>) => {
      setSearch(values.q ?? '');
      const next = new URLSearchParams();
      for (const [key, value] of Object.entries(values)) if (value) next.set(key, value);
      const qs = next.toString();
      router.replace(qs ? `${pathname}?${qs}` : pathname, { scroll: false });
    },
  };
};

export type TAdminListParams = ReturnType<typeof useAdminListParams>;
