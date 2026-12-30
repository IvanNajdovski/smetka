import { keepPreviousData, useInfiniteQuery, useQuery } from '@tanstack/react-query';
import type { IBrandPage, ICollectionList, ICollectionPage, ICompanyDirectory, ICompanyPage, IChainDirectory, IChainPage, ILandingBrandDirectory, ILandingProductRows, ILandingProductsPage, IProductPage, TSimilarBy } from '@smetka/shared-types';
import { nextListingPage } from '@smetka/validation';

import * as landingService from '@/api/services/landing/landing.service';
import * as watchlistService from '@/api/services/watchlist/watchlist.service';

export const LANDING_PRODUCTS_PAGE_SIZE = 12;
/** the home brand section shows two brands, then two more per click */
const LANDING_BRANDS_PAGE_SIZE = 2;

export const LANDING_HERO_QUERY_KEY = ['landing', 'hero'];

// the API caches this for 10 minutes and the stats change once a day
export const useLandingHeroQuery = () =>
  useQuery({ queryKey: LANDING_HERO_QUERY_KEY, queryFn: landingService.getLandingHero, staleTime: 10 * 60 * 1000 });

export const LANDING_HERO_CHAINS_QUERY_KEY = ['landing', 'hero', 'chains'];

// the hero's quick part (tabs, logos, flyers, all brands): shown before the highlights arrive
export const useLandingHeroChainsQuery = (enabled = true) =>
  useQuery({
    queryKey: LANDING_HERO_CHAINS_QUERY_KEY,
    enabled,
    queryFn: landingService.getLandingHeroChains,
    staleTime: 10 * 60 * 1000,
  });

export const COLLECTIONS_QUERY_KEY = ['landing', 'collections'];

// the seasonal collections (the home strip, the header link, /collections);
// the API caches them for 10 minutes. The home page renders them on the server
export const useCollectionsQuery = (initialData?: ICollectionList) =>
  useQuery({ queryKey: COLLECTIONS_QUERY_KEY, queryFn: landingService.getCollections, initialData, staleTime: 10 * 60 * 1000 });

// one collection's header and department chips; the server renders it with `initialData`
export const useCollectionPageQuery = (slug: string, initialData?: ICollectionPage) =>
  useQuery({
    queryKey: [...COLLECTIONS_QUERY_KEY, slug],
    queryFn: () => landingService.getCollectionPage(slug),
    initialData,
    staleTime: 10 * 60 * 1000,
  });

const LANDING_DEALS_QUERY_KEY = ['landing', 'deals'];

// the deals section's quick filters; cached by the API for 10 minutes too
export const useLandingDealsQuery = () =>
  useQuery({ queryKey: LANDING_DEALS_QUERY_KEY, queryFn: landingService.getLandingDeals, staleTime: 10 * 60 * 1000 });

const LANDING_DEALS_PAGE_SIZE = 12;

// the deals, a page at a time ("Load more"): one department, or all of them
// in turn
export const useLandingDealsInfiniteQuery = ({
  departmentId,
  q,
  enabled = true,
}: {
  departmentId?: string;
  q?: string;
  enabled?: boolean;
}) =>
  useInfiniteQuery({
    queryKey: [...LANDING_DEALS_QUERY_KEY, 'page', departmentId ?? 'all', q ?? ''],
    enabled,
    placeholderData: keepPreviousData,
    queryFn: ({ pageParam }) =>
      landingService.getLandingDealsPage({ departmentId, q, page: pageParam, pageSize: LANDING_DEALS_PAGE_SIZE }),
    initialPageParam: 0,
    getNextPageParam: nextListingPage,
    staleTime: 10 * 60 * 1000,
  });

// the compare list, a page at a time ("Load more"): optionally one
// department and/or the products one chain sells (by slug), and a search;
// the last results stay up while the next search loads. `followed`: only the
// logged-in user's watchlist ("My products", an authenticated route)
export const useLandingProductsInfiniteQuery = ({
  followed = false,
  enabled = true,
  initialPage,
  ...filter
}: {
  departmentId?: string;
  chain?: string;
  brandId?: string;
  /** the brands a company makes or distributes (the company page) */
  companyId?: string;
  categoryId?: string;
  preferDepartmentId?: string;
  q?: string;
  /** by price: cheapest or most expensive first */
  sort?: 'price' | 'price_desc';
  /** only new products (first listed in the last 30 days), newest first */
  fresh?: boolean;
  /** one seasonal collection's products (its slug) */
  collection?: string;
  followed?: boolean;
  enabled?: boolean;
  /** a server-rendered first page for exactly this filter */
  initialPage?: ILandingProductsPage;
}) =>
  useInfiniteQuery({
    enabled,
    initialData: initialPage ? { pages: [initialPage], pageParams: [0] } : undefined,
    queryKey: [
      followed ? 'watchlist' : 'landing',
      'products',
      filter.departmentId ?? 'all',
      filter.chain ?? 'all',
      filter.brandId ?? 'all',
      filter.companyId ?? 'all',
      filter.categoryId ?? 'all',
      filter.preferDepartmentId ?? '',
      filter.q ?? '',
      filter.sort ?? '',
      filter.fresh ? 'new' : '',
      filter.collection ?? '',
    ],
    placeholderData: keepPreviousData,
    queryFn: ({ pageParam }) => {
      const query = { ...filter, page: pageParam, pageSize: LANDING_PRODUCTS_PAGE_SIZE };
      return followed ? watchlistService.getWatchlistProducts(query) : landingService.getLandingProducts(query);
    },
    initialPageParam: 0,
    // the user's own list has no cap
    getNextPageParam: (last) => (followed ? ((last.page + 1) * last.pageSize < last.total ? last.page + 1 : undefined) : nextListingPage(last)),
    staleTime: 10 * 60 * 1000,
  });

// the brand and product pages; the API caches the brand page for 10 minutes
// the brand and product pages; the server renders them with `initialData`
// the home brand section: two brands per page, optionally one department's
// (on a chain page, `ownOnly` keeps the chain's own labels only)
export const useLandingBrandsInfiniteQuery = ({
  departmentId,
  q,
  chain,
  ownOnly,
}: {
  departmentId?: string;
  q?: string;
  chain?: string;
  ownOnly?: boolean;
}) =>
  useInfiniteQuery({
    queryKey: ['landing', 'brands', departmentId ?? 'all', q ?? '', chain ?? '', ownOnly ? 'own' : ''],
    placeholderData: keepPreviousData,
    queryFn: ({ pageParam }) =>
      landingService.getLandingBrands({
        departmentId,
        q,
        chain,
        ownOnly: ownOnly || undefined,
        page: pageParam,
        pageSize: LANDING_BRANDS_PAGE_SIZE,
      }),
    initialPageParam: 0,
    getNextPageParam: (last) => ((last.page + 1) * last.pageSize < last.total ? last.page + 1 : undefined),
    staleTime: 10 * 60 * 1000,
  });

export const useBrandPageQuery = (id: string, initialData?: IBrandPage, enabled = true) =>
  useQuery({
    queryKey: ['landing', 'brand', id],
    enabled,
    queryFn: () => landingService.getBrandPage(id),
    initialData,
    staleTime: 10 * 60 * 1000,
  });

// the company page; the server renders it with `initialData`, the API
// caches it for 10 minutes
export const useCompanyPageQuery = (id: string, initialData?: ICompanyPage) =>
  useQuery({
    queryKey: ['landing', 'company', id],
    queryFn: () => landingService.getCompanyPage(id),
    initialData,
    staleTime: 10 * 60 * 1000,
  });

// the company page's deals, a page at a time ("Load more")
export const useCompanyDealsInfiniteQuery = (id: string) =>
  useInfiniteQuery({
    queryKey: ['landing', 'company', id, 'deals'],
    queryFn: ({ pageParam }) => landingService.getCompanyDeals(id, { page: pageParam, pageSize: LANDING_DEALS_PAGE_SIZE }),
    initialPageParam: 0,
    getNextPageParam: nextListingPage,
    staleTime: 10 * 60 * 1000,
  });

export const useProductPageQuery = (id: string, initialData?: IProductPage) =>
  useQuery({
    queryKey: ['landing', 'product', id],
    queryFn: () => landingService.getProductPage(id),
    initialData,
    staleTime: 10 * 60 * 1000,
  });

// the chain page; the server renders it with `initialData` (its highlights
// come from the API's 10-minute hero cache)
export const useChainPageQuery = (slug: string, initialData?: IChainPage) =>
  useQuery({
    queryKey: ['landing', 'chain', slug],
    queryFn: () => landingService.getChainPage(slug),
    initialData,
    staleTime: 10 * 60 * 1000,
  });

// the /chains page: every chain with its stores; the server renders it with
// `initialData` (the API caches it for 10 minutes)
export const useChainDirectoryQuery = (initialData?: IChainDirectory) =>
  useQuery({
    queryKey: ['landing', 'chains'],
    queryFn: landingService.getChainDirectory,
    initialData,
    staleTime: 10 * 60 * 1000,
  });

export const BRAND_DIRECTORY_PAGE_SIZE = 20;

// the /brands page: every brand, a page at a time ("Load more"), optionally
// one department and a name search; the first page without a search comes from the server
export const useBrandDirectoryInfiniteQuery = (q: string | undefined, departmentId: string | undefined, initialPage?: ILandingBrandDirectory) =>
  useInfiniteQuery({
    queryKey: ['landing', 'brands', 'directory', departmentId ?? 'all', q ?? ''],
    placeholderData: keepPreviousData,
    queryFn: ({ pageParam }) =>
      landingService.getBrandDirectory({ q, departmentId, page: pageParam, pageSize: BRAND_DIRECTORY_PAGE_SIZE }),
    initialPageParam: 0,
    initialData: !q && !departmentId && initialPage ? { pages: [initialPage], pageParams: [0] } : undefined,
    getNextPageParam: (last) => ((last.page + 1) * last.pageSize < last.total ? last.page + 1 : undefined),
    staleTime: 10 * 60 * 1000,
  });

export const COMPANY_DIRECTORY_PAGE_SIZE = 30;

// the /companies page (signed-in users only): every company with a page, a
// page at a time ("Load more"), optionally a name search; fetched only once
// the session is known (`enabled`)
export const useCompanyDirectoryInfiniteQuery = (q: string | undefined, departmentId?: string, country?: string, initialPage?: ICompanyDirectory) =>
  useInfiniteQuery({
    queryKey: ['landing', 'companies', 'directory', q ?? '', departmentId ?? '', country ?? ''],
    placeholderData: keepPreviousData,
    queryFn: ({ pageParam }) => landingService.getCompanyDirectory({ q, departmentId, country, page: pageParam, pageSize: COMPANY_DIRECTORY_PAGE_SIZE }),
    initialPageParam: 0,
    initialData: !q && !departmentId && !country && initialPage ? { pages: [initialPage], pageParams: [0] } : undefined,
    getNextPageParam: (last) => ((last.page + 1) * last.pageSize < last.total ? last.page + 1 : undefined),
    staleTime: 10 * 60 * 1000,
  });

// the /products page's rows: every department, or one department's
// subcategories; the server renders the department rows (`initialData`)
export const useProductRowsQuery = (departmentId?: string, initialData?: ILandingProductRows, enabled = true) =>
  useQuery({
    queryKey: ['landing', 'products', 'rows', departmentId ?? 'all'],
    enabled,
    placeholderData: keepPreviousData,
    queryFn: () => landingService.getProductRows(departmentId),
    // the server-rendered rows, when they're this department's (or "All")
    initialData: initialData && initialData.department?.id === departmentId ? initialData : undefined,
    staleTime: 10 * 60 * 1000,
  });

// a search "By category": only the rows with a match, each with its matches
export const useProductSearchRowsQuery = (q: string | undefined, departmentId: string | undefined, enabled: boolean) =>
  useQuery({
    queryKey: ['landing', 'products', 'rows', 'search', departmentId ?? 'all', q ?? ''],
    enabled: enabled && Boolean(q),
    placeholderData: keepPreviousData,
    queryFn: () => landingService.getProductRows(departmentId, undefined, q),
    staleTime: 10 * 60 * 1000,
  });

// the brand page's "By category": a row per subcategory of the brand's products
// /brands "By category": every department as a row of brands, fetched on the first switch
export const useBrandRowsQuery = (enabled: boolean) =>
  useQuery({
    queryKey: ['landing', 'brands', 'rows'],
    enabled,
    queryFn: landingService.getBrandRows,
    staleTime: 10 * 60 * 1000,
  });

export const useBrandProductRowsQuery = (brandId: string, enabled = true, q?: string) =>
  useQuery({
    queryKey: ['landing', 'products', 'rows', 'brand', brandId, q ?? ''],
    enabled,
    placeholderData: keepPreviousData,
    queryFn: () => landingService.getProductRows(undefined, brandId, q),
    staleTime: 10 * 60 * 1000,
  });

// the product page's stores per chain: fetched when a chain's availability
// popover first opens, then shared by every chain's
export const useProductStoresQuery = (goldProductId: string) =>
  useQuery({
    queryKey: ['landing', 'products', goldProductId, 'stores'],
    queryFn: () => landingService.getProductStores(goldProductId),
    staleTime: 10 * 60 * 1000,
  });

// the product page's price graph; the page does without it, so one try is enough
export const useProductPriceHistoryQuery = (goldProductId: string) =>
  useQuery({
    queryKey: ['landing', 'products', goldProductId, 'price-history'],
    queryFn: () => landingService.getProductPriceHistory(goldProductId),
    staleTime: 60 * 60 * 1000,
    retry: false,
  });

// the product page's "Similar by" chips (each option's count) and its row,
// one option at a time; the API caches both like the public list
export const useSimilarOptionsQuery = (id: string) =>
  useQuery({
    queryKey: ['landing', 'products', id, 'similar', 'options'],
    queryFn: () => landingService.getSimilarOptions(id),
    staleTime: 10 * 60 * 1000,
  });

export const useSimilarProductsInfiniteQuery = (id: string, by: TSimilarBy) =>
  useInfiniteQuery({
    queryKey: ['landing', 'products', id, 'similar', by],
    placeholderData: keepPreviousData,
    queryFn: ({ pageParam }) => landingService.getSimilarProducts(id, { by, page: pageParam, pageSize: LANDING_PRODUCTS_PAGE_SIZE }),
    initialPageParam: 0,
    getNextPageParam: nextListingPage,
    staleTime: 10 * 60 * 1000,
  });

/** whether a card's price is unusual for the last 30 days: `cardVerdict` picks
 *  what to say. The card does without it, so one try is enough */
export const usePriceCheckQuery = (id: string) =>
  useQuery({
    queryKey: ['price-check', id],
    queryFn: () => landingService.loadPriceCheck(id),
    staleTime: 60 * 60 * 1000,
    retry: false,
  });
