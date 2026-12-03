import { keepPreviousData, useInfiniteQuery, useQuery } from '@tanstack/react-query';

import * as landingService from '@/api/services/landing/landing.service';

export const PRODUCTS_PAGE_SIZE = 24;

export const PRODUCTS_QUERY_KEY = ['products'];

/** product search, a page at a time (Search tab); `q` is already debounced */
export const useProductSearchInfiniteQuery = (q: string) =>
  useInfiniteQuery({
    queryKey: [...PRODUCTS_QUERY_KEY, 'search', q],
    initialPageParam: 0,
    queryFn: ({ pageParam }) => landingService.getProducts({ q, page: pageParam, pageSize: PRODUCTS_PAGE_SIZE }),
    getNextPageParam: (lastPage) =>
      (lastPage.page + 1) * lastPage.pageSize < lastPage.total ? lastPage.page + 1 : undefined,
    enabled: q.length > 0,
    placeholderData: keepPreviousData,
  });

export const useProductPageQuery = (id: string) =>
  useQuery({ queryKey: [...PRODUCTS_QUERY_KEY, id], queryFn: () => landingService.getProductPage(id) });

/** each chain's stores listing the product today; loaded when the user opens them */
export const useProductStoresQuery = (id: string, enabled: boolean) =>
  useQuery({
    queryKey: [...PRODUCTS_QUERY_KEY, id, 'stores'],
    queryFn: () => landingService.getProductStores(id),
    enabled,
  });

/** today's prices for the shopping list's lines (up to 300 ids, one request) */
export const useListProductsQuery = (ids: string[]) =>
  useQuery({
    queryKey: [...PRODUCTS_QUERY_KEY, 'list', [...ids].sort().join(',')],
    queryFn: () => landingService.getProducts({ ids: ids.join(','), pageSize: 60 }),
    enabled: ids.length > 0,
    placeholderData: keepPreviousData,
  });
