import { keepPreviousData, useInfiniteQuery, useQuery } from '@tanstack/react-query';
import { nextListingPage } from '@smetka/validation';

import * as landingService from '@/api/services/landing/landing.service';
import { ErrorHelpers } from '@/utils/helpers/error.helpers';
import { canKeepPreviousProducts, isSearchRefined, type TProductFilter } from '@/utils/helpers/product-filter.helpers';

export const PRODUCTS_PAGE_SIZE = 24;

export const PRODUCTS_QUERY_KEY = ['products'];

const HOUR_MS = 60 * 60 * 1000;

// a 404 is an answer: asking again only delays it
const retryUnlessMissing = (failures: number, error: Error) => failures < 3 && !ErrorHelpers.isMissing(error);

// an empty result isn't kept: "nothing found" would be said of the new search
const keepRows = <TData extends { pages: { items: unknown[] }[] }>(previous: TData | undefined, isKept: boolean) =>
  isKept && previous?.pages[0]?.items.length ? previous : undefined;

const nextPage = (lastPage: { page: number; pageSize: number; total: number }) =>
  (lastPage.page + 1) * lastPage.pageSize < lastPage.total ? lastPage.page + 1 : undefined;

/** products a page at a time: a search (`q`, already debounced), a
 *  department's or subcategory's, a brand's (`brandId`), a chain's (`chain` slug)
 *  or a seasonal collection's (`collection` slug) */
export const useProductsInfiniteQuery = (filter: TProductFilter, enabled = true) =>
  useInfiniteQuery({
    queryKey: [...PRODUCTS_QUERY_KEY, 'page', filter],
    initialPageParam: 0,
    queryFn: ({ pageParam }) =>
      landingService.getProducts({ ...filter, page: pageParam, pageSize: PRODUCTS_PAGE_SIZE }),
    getNextPageParam: nextListingPage,
    enabled,
    // a new category or an unrelated search starts from the skeletons, never the last one's products
    placeholderData: (previous, previousQuery) =>
      keepRows(previous, canKeepPreviousProducts(previousQuery?.queryKey[2] as TProductFilter | undefined, filter)),
  });

/** Search's chips: the departments, or with `departmentId` its subcategories */
export const useProductCategoriesQuery = (departmentId?: string, enabled = true) =>
  useQuery({
    queryKey: [...PRODUCTS_QUERY_KEY, 'categories', departmentId ?? 'all'],
    queryFn: () => landingService.getProductRows(departmentId),
    select: (data) =>
      data.rows.map((row) => ({
        ...row.category,
        total: row.total,
        photo: row.items.find((item) => item.imageUrl)?.imageUrl,
      })),
    staleTime: HOUR_MS,
    enabled,
  });

export const useProductPageQuery = (id: string) =>
  useQuery({
    queryKey: [...PRODUCTS_QUERY_KEY, id],
    queryFn: () => landingService.getProductPage(id),
    retry: retryUnlessMissing,
  });

/** where a missing product's page went, when it was merged into another */
export const useProductRedirectQuery = (id: string, enabled: boolean) =>
  useQuery({
    queryKey: [...PRODUCTS_QUERY_KEY, id, 'redirect'],
    queryFn: () => landingService.getProductRedirect(id),
    retry: retryUnlessMissing,
    enabled,
  });

/** each chain's stores listing the product today; loaded when the user opens them */
export const useProductStoresQuery = (id: string, enabled: boolean) =>
  useQuery({
    queryKey: [...PRODUCTS_QUERY_KEY, id, 'stores'],
    queryFn: () => landingService.getProductStores(id),
    enabled,
  });

/** today's lowest price against the last 30 days; the page does without it */
export const useProductPriceCheckQuery = (id: string) =>
  useQuery({
    queryKey: [...PRODUCTS_QUERY_KEY, id, 'price-check'],
    queryFn: () => landingService.getProductPriceCheck(id),
    staleTime: HOUR_MS,
  });

/** each chain's price over time, for the graph; the page does without it */
export const useProductPriceHistoryQuery = (id: string) =>
  useQuery({
    queryKey: [...PRODUCTS_QUERY_KEY, id, 'price-history'],
    queryFn: () => landingService.getProductPriceHistory(id),
    staleTime: HOUR_MS,
  });

/** today's prices for the shopping list's lines */
export const useListProductsQuery = (ids: string[]) =>
  useQuery({
    queryKey: [...PRODUCTS_QUERY_KEY, 'list', [...ids].sort().join(',')],
    queryFn: () => landingService.getListProducts(ids),
    enabled: ids.length > 0,
    placeholderData: keepPreviousData,
  });

/** today's deal departments and total (prices change once a day) */
export const useDealsQuery = () =>
  useQuery({ queryKey: ['deals'], queryFn: landingService.getDeals, staleTime: HOUR_MS });

/** today's deals a page at a time, all or one department */
export const useDealsInfiniteQuery = (departmentId?: string, pageSize = PRODUCTS_PAGE_SIZE) =>
  useInfiniteQuery({
    queryKey: ['deals', 'page', departmentId ?? 'all', pageSize],
    initialPageParam: 0,
    queryFn: ({ pageParam }) => landingService.getDealsPage({ departmentId, page: pageParam, pageSize }),
    getNextPageParam: nextListingPage,
    staleTime: HOUR_MS,
  });

export const useBrandDirectoryInfiniteQuery = (q: string) =>
  useInfiniteQuery({
    queryKey: ['brands', 'directory', q],
    initialPageParam: 0,
    queryFn: ({ pageParam }) => landingService.getBrandDirectory({ q: q || undefined, page: pageParam }),
    getNextPageParam: nextPage,
    placeholderData: (previous, previousQuery) =>
      keepRows(previous, isSearchRefined(previousQuery?.queryKey[2] as string | undefined, q)),
  });

export const useBrandPageQuery = (id: string) =>
  useQuery({ queryKey: ['brands', id], queryFn: () => landingService.getBrandPage(id) });

export const useChainDirectoryQuery = () =>
  useQuery({ queryKey: ['chains'], queryFn: landingService.getChainDirectory, staleTime: HOUR_MS });

export const useChainPageQuery = (slug: string) =>
  useQuery({ queryKey: ['chains', slug], queryFn: () => landingService.getChainPage(slug) });

/** the seasonal collections (Home's "In season") */
export const useCollectionsQuery = () =>
  useQuery({ queryKey: ['collections'], queryFn: landingService.getCollections, staleTime: HOUR_MS });

/** one collection's header, departments and the others in season; its
 *  products are `useProductsInfiniteQuery({ collection })` */
export const useCollectionPageQuery = (slug: string) =>
  useQuery({ queryKey: ['collections', slug], queryFn: () => landingService.getCollectionPage(slug), staleTime: HOUR_MS });

export const useCheaperQuery = (id: string) =>
  useQuery({ queryKey: ['cheaper', id], queryFn: () => landingService.getCheaper(id), staleTime: HOUR_MS });

export const useSimilarQuery = (id: string) =>
  useQuery({ queryKey: ['similar', id], queryFn: () => landingService.getSimilar(id), staleTime: HOUR_MS });

export const useHighlightsQuery = () =>
  useQuery({ queryKey: ['chain-highlights'], queryFn: landingService.getHighlights, staleTime: HOUR_MS });

/** whether a card's price is unusual for the last 30 days: `cardVerdict` picks
 *  what to say. The card does without it, so one try is enough */
export const usePriceCheckQuery = (id: string) =>
  useQuery({
    queryKey: ['price-check', id],
    queryFn: () => landingService.loadPriceCheck(id),
    staleTime: 60 * 60 * 1000,
    retry: false,
  });
