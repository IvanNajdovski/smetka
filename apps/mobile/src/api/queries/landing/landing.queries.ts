import { keepPreviousData, useInfiniteQuery, useQuery } from '@tanstack/react-query';

import type { TLandingProductsQuery } from '@smetka/validation';

import * as landingService from '@/api/services/landing/landing.service';

export const PRODUCTS_PAGE_SIZE = 24;

export const PRODUCTS_QUERY_KEY = ['products'];

const nextPage = (lastPage: { page: number; pageSize: number; total: number }) =>
  (lastPage.page + 1) * lastPage.pageSize < lastPage.total ? lastPage.page + 1 : undefined;

/** products a page at a time: a search (`q`, already debounced), a brand's
 *  (`brandId`) or a chain's (`chain` slug) */
export const useProductsInfiniteQuery = (
  filter: Pick<Partial<TLandingProductsQuery>, 'q' | 'brandId' | 'categoryId' | 'chain'>,
  enabled = true,
) =>
  useInfiniteQuery({
    queryKey: [...PRODUCTS_QUERY_KEY, 'page', filter],
    initialPageParam: 0,
    queryFn: ({ pageParam }) =>
      landingService.getProducts({ ...filter, page: pageParam, pageSize: PRODUCTS_PAGE_SIZE }),
    getNextPageParam: nextPage,
    enabled,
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

const HOUR_MS = 60 * 60 * 1000;

/** today's deal departments and total (prices change once a day) */
export const useDealsQuery = () =>
  useQuery({ queryKey: ['deals'], queryFn: landingService.getDeals, staleTime: HOUR_MS });

/** today's deals a page at a time, all or one department */
export const useDealsInfiniteQuery = (departmentId?: string, pageSize = PRODUCTS_PAGE_SIZE) =>
  useInfiniteQuery({
    queryKey: ['deals', 'page', departmentId ?? 'all', pageSize],
    initialPageParam: 0,
    queryFn: ({ pageParam }) => landingService.getDealsPage({ departmentId, page: pageParam, pageSize }),
    getNextPageParam: nextPage,
    placeholderData: keepPreviousData,
    staleTime: HOUR_MS,
  });

export const useBrandDirectoryInfiniteQuery = (q: string) =>
  useInfiniteQuery({
    queryKey: ['brands', 'directory', q],
    initialPageParam: 0,
    queryFn: ({ pageParam }) => landingService.getBrandDirectory({ q: q || undefined, page: pageParam }),
    getNextPageParam: nextPage,
    placeholderData: keepPreviousData,
  });

export const useBrandPageQuery = (id: string) =>
  useQuery({ queryKey: ['brands', id], queryFn: () => landingService.getBrandPage(id) });

export const useChainDirectoryQuery = () =>
  useQuery({ queryKey: ['chains'], queryFn: landingService.getChainDirectory, staleTime: HOUR_MS });

export const useChainPageQuery = (slug: string) =>
  useQuery({ queryKey: ['chains', slug], queryFn: () => landingService.getChainPage(slug) });
