import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';

import type {
  QualityReviewLayerEnum,
  QualityReviewVerdictEnum,
  SilverReviewModeEnum,
} from '@smetka/shared-types';
import type {
  TAddGoldImageInput,
  TAuditFindingsQueryInput,
  TResolveAuditFindingInput,
  TCreateBrandInput,
  TCreateManufacturerInput,
  TDecideImageCheckInput,
  TDecideImageSuggestionInput,
  TDecideBrandImageSuggestionInput,
  TFlagGoldImageInput,
  TMissingImageDepartment,
  TResolveBrandInput,
  TResolveCategoryConflictInput,
  TResolveEnglishNameInput,
  TResolveProductNameInput,
  TResolveSizeReviewInput,
  TResolveListingCheckInput,
  TOrderGoldImagesInput,
  TSetSaleTypeInput,
  TUpdateBrandInput,
  TAddBrandDistributorInput,
  TUpdateChainInput,
  TUpdateManufacturerInput,
  TReviewQueueQueryInput,
  TResolveTaxNumberInput,
  TSetStoreHoursInput,
} from '@smetka/validation';

import * as adminService from '@/api/services/admin/admin.service';
import * as adminDataService from '@/api/services/admin/admin-data.service';
import { ADMIN_DATA_QUERY_KEY } from '@/api/queries/admin/admin-data.queries';

const CATALOG_CATEGORIES_QUERY_KEY = ['catalog-categories'];
const CATALOG_PRODUCTS_QUERY_KEY = ['catalog-products'];
const CATEGORY_SUGGESTIONS_QUERY_KEY = ['category-suggestions'];
const BRANDS_QUERY_KEY = ['brands'];
const MANUFACTURERS_QUERY_KEY = ['manufacturers'];
const CHAINS_QUERY_KEY = ['chains'];
const QUALITY_REVIEW_QUERY_KEY = ['quality-review'];

export const useCatalogCategoriesQuery = () =>
  useQuery({
    queryKey: CATALOG_CATEGORIES_QUERY_KEY,
    queryFn: () => adminService.listCatalogCategories(),
  });

export const useCategorySuggestionsQuery = (categoryId: string | undefined) =>
  useQuery({
    queryKey: [...CATEGORY_SUGGESTIONS_QUERY_KEY, categoryId],
    queryFn: () => adminService.getCategorySuggestions(categoryId!),
    enabled: Boolean(categoryId),
  });

// lazy — only fetched once a product card's "Similar products" panel is
// expanded, since the frontend renders many cards at once and this is a
// per-product query (see enabled below).
export const useSimilarProductsQuery = (productId: string, expanded: boolean) =>
  useQuery({
    queryKey: ['similar-products', productId],
    queryFn: () => adminService.getSimilarProducts(productId),
    enabled: expanded,
  });

const invalidateCatalog = (queryClient: ReturnType<typeof useQueryClient>) => {
  queryClient.invalidateQueries({ queryKey: CATALOG_PRODUCTS_QUERY_KEY });
  queryClient.invalidateQueries({ queryKey: ADMIN_DATA_QUERY_KEY });
  queryClient.invalidateQueries({ queryKey: CATALOG_CATEGORIES_QUERY_KEY });
  queryClient.invalidateQueries({ queryKey: CATEGORY_SUGGESTIONS_QUERY_KEY });
  // an attached raw string must disappear from any open "attach item"
  // search (it's no longer unmatched); a merge/remove/attach can also
  // change what a "similar products" panel would show for other cards.
  // Real gap found live 2026-09-02: neither was in this invalidation list,
  // so attaching an item left it visible in the unmatched search until an
  // unrelated action happened to refetch it.
  queryClient.invalidateQueries({ queryKey: ['unmatched'] });
  queryClient.invalidateQueries({ queryKey: ['similar-products'] });
};

// a gold product's images (upload, add by URL, reorder, delete); each
// returns the hydrated product, and the catalog list refetches
export const useUploadGoldImageMutation = () => {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ productId, file, sourceUrl, shows }: { productId: string; file: File; sourceUrl?: string; shows?: string }) =>
      adminService.uploadGoldImage(productId, file, sourceUrl, shows),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: [...REVIEW_QUEUE_QUERY_KEY, 'duplicates'] });
      queryClient.invalidateQueries({ queryKey: CATALOG_PRODUCTS_QUERY_KEY });
  queryClient.invalidateQueries({ queryKey: ADMIN_DATA_QUERY_KEY });
      queryClient.invalidateQueries({ queryKey: QUALITY_REVIEW_QUERY_KEY });
    },
  });
};

export const useAddGoldImageUrlMutation = () => {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ productId, body }: { productId: string; body: TAddGoldImageInput }) =>
      adminService.addGoldImageUrl(productId, body),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: CATALOG_PRODUCTS_QUERY_KEY });
  queryClient.invalidateQueries({ queryKey: ADMIN_DATA_QUERY_KEY });
      queryClient.invalidateQueries({ queryKey: QUALITY_REVIEW_QUERY_KEY });
    },
  });
};

export const useOrderGoldImagesMutation = () => {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ productId, body }: { productId: string; body: TOrderGoldImagesInput }) =>
      adminService.orderGoldImages(productId, body),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: CATALOG_PRODUCTS_QUERY_KEY });
  queryClient.invalidateQueries({ queryKey: ADMIN_DATA_QUERY_KEY });
      queryClient.invalidateQueries({ queryKey: QUALITY_REVIEW_QUERY_KEY });
    },
  });
};

export const useDeleteGoldImageMutation = () => {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ productId, imageId }: { productId: string; imageId: string }) =>
      adminService.deleteGoldImage(productId, imageId),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: [...REVIEW_QUEUE_QUERY_KEY, 'duplicates'] });
      queryClient.invalidateQueries({ queryKey: CATALOG_PRODUCTS_QUERY_KEY });
  queryClient.invalidateQueries({ queryKey: ADMIN_DATA_QUERY_KEY });
      queryClient.invalidateQueries({ queryKey: QUALITY_REVIEW_QUERY_KEY });
    },
  });
};

export const useMergeProductsMutation = () => {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ keeperProductId, memberProductIds }: { keeperProductId: string; memberProductIds: string[] }) =>
      adminService.mergeProducts(keeperProductId, memberProductIds),
    onSuccess: () => invalidateCatalog(queryClient),
  });
};

export const useAssignCategoryMutation = () => {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ productId, categoryId }: { productId: string; categoryId: string }) =>
      adminService.assignCategory(productId, categoryId),
    onSuccess: () => invalidateCatalog(queryClient),
  });
};

export const useUpdateBrandMutation = () => {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ brandId, body }: { brandId: string; body: TUpdateBrandInput }) =>
      adminService.updateBrand(brandId, body),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: BRANDS_QUERY_KEY });
      queryClient.invalidateQueries({ queryKey: MANUFACTURERS_QUERY_KEY });
      queryClient.invalidateQueries({ queryKey: ADMIN_DATA_QUERY_KEY });
    },
  });
};

export const useAddBrandDistributorMutation = () => {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ brandId, body }: { brandId: string; body: TAddBrandDistributorInput }) =>
      adminService.addBrandDistributor(brandId, body),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: BRANDS_QUERY_KEY });
      queryClient.invalidateQueries({ queryKey: ADMIN_DATA_QUERY_KEY });
    },
  });
};

export const useRemoveBrandDistributorMutation = () => {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ brandId, distributorId }: { brandId: string; distributorId: string }) =>
      adminService.removeBrandDistributor(brandId, distributorId),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: BRANDS_QUERY_KEY });
      queryClient.invalidateQueries({ queryKey: ADMIN_DATA_QUERY_KEY });
    },
  });
};

export const useUploadBrandLogoMutation = () => {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ brandId, file }: { brandId: string; file: File }) =>
      adminService.uploadBrandLogo(brandId, file),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: BRANDS_QUERY_KEY });
      queryClient.invalidateQueries({ queryKey: ADMIN_DATA_QUERY_KEY });
    },
  });
};

export const useUploadBrandImageMutation = () => {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ brandId, file }: { brandId: string; file: File }) =>
      adminService.uploadBrandImage(brandId, file),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: BRANDS_QUERY_KEY });
      queryClient.invalidateQueries({ queryKey: ADMIN_DATA_QUERY_KEY });
    },
  });
};

// lazy — only fetched once a BrandAdminCard's product list is expanded,
// same reasoning as useSimilarProductsQuery above (many cards render at
// once, this is a per-brand query).
export const useBrandProductsQuery = (brandId: string, page: number, pageSize: number, expanded: boolean) =>
  useQuery({
    queryKey: ['brand-products', brandId, page],
    queryFn: () => adminService.getBrandProducts(brandId, pageSize, page * pageSize),
    enabled: expanded,
    placeholderData: keepPreviousData,
  });

export const useMergeBrandsMutation = () => {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ keeperBrandId, memberBrandIds }: { keeperBrandId: string; memberBrandIds: string[] }) =>
      adminService.mergeBrands(keeperBrandId, memberBrandIds),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: BRANDS_QUERY_KEY });
      queryClient.invalidateQueries({ queryKey: ADMIN_DATA_QUERY_KEY });
    },
  });
};

export const useCreateBrandMutation = () => {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (body: TCreateBrandInput) => adminService.createBrand(body),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: BRANDS_QUERY_KEY });
      queryClient.invalidateQueries({ queryKey: ADMIN_DATA_QUERY_KEY });
    },
  });
};

export const useResolveBrandMutation = () => {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ productId, body }: { productId: string; body: TResolveBrandInput }) =>
      adminService.resolveBrand(productId, body),
    onSuccess: () => invalidateCatalog(queryClient),
  });
};

export const useSetSaleTypeMutation = () => {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ productId, body }: { productId: string; body: TSetSaleTypeInput }) =>
      adminService.setSaleType(productId, body),
    onSuccess: () => invalidateCatalog(queryClient),
  });
};

// lazy variant of useBrandsQuery for the resolution queue's "link to
// brand" combobox — only ONE card is ever in link-mode at a time (see
// UnresolvedProductCard), so `enabled` keeps every other rendered card
// from also firing a search query.
export const useBrandSearchQuery = (search: string, enabled: boolean) =>
  useQuery({
    queryKey: [...BRANDS_QUERY_KEY, 'search', search],
    queryFn: async () => (await adminDataService.pageBrands({ search: search || undefined, limit: 20 })).items,
    enabled,
  });

// lazy variant for the brand card's manufacturer picker — only fetched
// while that card's picker is open, same reasoning as useBrandSearchQuery.
export const useManufacturerSearchQuery = (search: string, enabled: boolean) =>
  useQuery({
    queryKey: [...MANUFACTURERS_QUERY_KEY, 'search', search],
    queryFn: async () => (await adminDataService.pageManufacturers({ search: search || undefined, limit: 20 })).items,
    enabled,
  });

// lazy — only fetched once a manufacturer's brand list is expanded
export const useManufacturerBrandsQuery = (manufacturerId: string, page: number, pageSize: number, expanded: boolean) =>
  useQuery({
    queryKey: [...MANUFACTURERS_QUERY_KEY, 'brands', manufacturerId, page],
    queryFn: () => adminService.getManufacturerBrands(manufacturerId, pageSize, page * pageSize),
    enabled: expanded,
    placeholderData: keepPreviousData,
  });

// a brand's manufacturer shows on both pages, so both lists refresh
export const useCreateManufacturerMutation = () => {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (body: TCreateManufacturerInput) => adminService.createManufacturer(body),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: MANUFACTURERS_QUERY_KEY });
      queryClient.invalidateQueries({ queryKey: ADMIN_DATA_QUERY_KEY });
    },
  });
};

export const useUpdateManufacturerMutation = () => {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ manufacturerId, body }: { manufacturerId: string; body: TUpdateManufacturerInput }) =>
      adminService.updateManufacturer(manufacturerId, body),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: MANUFACTURERS_QUERY_KEY });
      queryClient.invalidateQueries({ queryKey: BRANDS_QUERY_KEY });
      queryClient.invalidateQueries({ queryKey: ADMIN_DATA_QUERY_KEY });
    },
  });
};

export const useUploadManufacturerLogoMutation = () => {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ manufacturerId, file }: { manufacturerId: string; file: File }) =>
      adminService.uploadManufacturerLogo(manufacturerId, file),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: MANUFACTURERS_QUERY_KEY });
      queryClient.invalidateQueries({ queryKey: ADMIN_DATA_QUERY_KEY });
    },
  });
};

export const useChainsQuery = () =>
  useQuery({
    queryKey: CHAINS_QUERY_KEY,
    queryFn: () => adminService.listChains(),
  });

// "Ingest now": the worker runs it within a minute; the Runs page shows it
// both refresh the runs (the Chains cards read today's board) right away
export const useQueueChainIngestMutation = () => {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (chainId: string) => adminService.queueChainIngest(chainId),
    onSettled: () => queryClient.invalidateQueries({ queryKey: PIPELINE_RUNS_QUERY_KEY }),
  });
};

// "Stop ingest": a queued run stops at once, a running one within a minute
export const useStopChainIngestMutation = () => {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (chainId: string) => adminService.stopChainIngest(chainId),
    onSettled: () => queryClient.invalidateQueries({ queryKey: PIPELINE_RUNS_QUERY_KEY }),
  });
};

export const useUpdateChainMutation = () => {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ chainId, body }: { chainId: string; body: TUpdateChainInput }) =>
      adminService.updateChain(chainId, body),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: CHAINS_QUERY_KEY });
      queryClient.invalidateQueries({ queryKey: ADMIN_DATA_QUERY_KEY });
    },
  });
};

export const useUploadChainLogoMutation = () => {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ chainId, file }: { chainId: string; file: File }) => adminService.uploadChainLogo(chainId, file),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: CHAINS_QUERY_KEY });
      queryClient.invalidateQueries({ queryKey: ADMIN_DATA_QUERY_KEY });
    },
  });
};

/** a To review queue's search, chain (slug) and blocker */
export interface IQueueFilters {
  search?: string;
  chain?: string;
  blocker?: string;
  /** To review > Audit only */
  minScore?: number;
}

export interface IAuditFilters extends IQueueFilters {
  sort?: TAuditFindingsQueryInput['sort'];
}

const queueQuery = (filters: IQueueFilters, page: number, pageSize: number): TReviewQueueQueryInput => ({
  ...filters,
  limit: pageSize,
  offset: page * pageSize,
});

// Review samples are random: a refetch would reshuffle the page under the
// reviewer, so they're fetched once and only replaced on "Refresh".
export const useSilverReviewSampleQuery = (
  mode: SilverReviewModeEnum,
  page: number,
  pageSize: number,
  filters: IQueueFilters = {},
  enabled = true,
) =>
  useQuery({
    queryKey: [...QUALITY_REVIEW_QUERY_KEY, 'silver', mode, filters.chain ?? 'all', filters.search ?? '', page],
    queryFn: () => adminService.sampleSilverForReview(mode, filters.chain, pageSize, page * pageSize, filters.search),
    enabled,
    placeholderData: keepPreviousData,
    staleTime: Infinity,
    refetchOnWindowFocus: false,
  });

export const useMarkReviewedMutation = () => {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({
      layer,
      productId,
      verdict,
      note,
    }: {
      layer: QualityReviewLayerEnum;
      productId: string;
      verdict: QualityReviewVerdictEnum;
      note?: string;
    }) => adminService.markReviewed(layer, productId, verdict, note),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: [...QUALITY_REVIEW_QUERY_KEY, 'counts'] }),
  });
};

export const useSetSilverCategoryMutation = () => {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ silverProductId, categoryId }: { silverProductId: string; categoryId: string }) =>
      adminService.setSilverCategory(silverProductId, categoryId),
    onSuccess: () => invalidateCatalog(queryClient),
  });
};

const REVIEW_QUEUE_QUERY_KEY = ['review-queue'];

export const useReviewQueueCountsQuery = () =>
  useQuery({
    queryKey: [...REVIEW_QUEUE_QUERY_KEY, 'counts'],
    queryFn: () => adminService.getReviewQueueCounts(),
  });

// queue pages are drawn once and shrink locally as items are settled (the
// same as the Quality review samples); "Next page" draws again
export const useCategoryConflictsQuery = (page: number, pageSize: number) =>
  useQuery({
    queryKey: [...REVIEW_QUEUE_QUERY_KEY, 'categories', page],
    queryFn: () => adminService.listCategoryConflicts(pageSize, page * pageSize),
    placeholderData: keepPreviousData,
    staleTime: Infinity,
    refetchOnWindowFocus: false,
  });

export const useEnglishNameReviewsQuery = (page: number, pageSize: number, filters: IQueueFilters = {}, enabled = true) =>
  useQuery({
    queryKey: [...REVIEW_QUEUE_QUERY_KEY, 'english-names', filters, page],
    queryFn: () => adminService.listEnglishNameReviews(queueQuery(filters, page, pageSize)),
    enabled,
    placeholderData: keepPreviousData,
    staleTime: Infinity,
    refetchOnWindowFocus: false,
  });

export const useProductNameReviewsQuery = (page: number, pageSize: number, filters: IQueueFilters = {}, enabled = true) =>
  useQuery({
    queryKey: [...REVIEW_QUEUE_QUERY_KEY, 'names', filters, page],
    queryFn: () => adminService.listProductNameReviews(queueQuery(filters, page, pageSize)),
    enabled,
    placeholderData: keepPreviousData,
    staleTime: Infinity,
    refetchOnWindowFocus: false,
  });

export const useSizeReviewsQuery = (page: number, pageSize: number) =>
  useQuery({
    queryKey: [...REVIEW_QUEUE_QUERY_KEY, 'sizes', page],
    queryFn: () => adminService.listSizeReviews(pageSize, page * pageSize),
    placeholderData: keepPreviousData,
    staleTime: Infinity,
    refetchOnWindowFocus: false,
  });

export const useListingChecksQuery = (page: number, pageSize: number, filters: IQueueFilters = {}, enabled = true) =>
  useQuery({
    queryKey: [...REVIEW_QUEUE_QUERY_KEY, 'listings', filters, page],
    queryFn: () => adminService.listListingChecks(queueQuery(filters, page, pageSize)),
    enabled,
    placeholderData: keepPreviousData,
    staleTime: Infinity,
    refetchOnWindowFocus: false,
  });

export const useDuplicatesQuery = (page: number, pageSize: number, filters: IQueueFilters = {}, enabled = true) =>
  useQuery({
    queryKey: [...REVIEW_QUEUE_QUERY_KEY, 'duplicates', filters, page],
    queryFn: () => adminService.listDuplicates(queueQuery(filters, page, pageSize)),
    enabled,
    placeholderData: keepPreviousData,
    staleTime: Infinity,
    refetchOnWindowFocus: false,
  });

export const useApproveDuplicateMutation = () => {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ id, keeperProductId, memberProductIds }: { id: string; keeperProductId: string; memberProductIds: string[] }) =>
      adminService.approveDuplicate(id, keeperProductId, memberProductIds),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: [...REVIEW_QUEUE_QUERY_KEY, 'counts'] });
      invalidateCatalog(queryClient);
    },
  });
};

export const useRejectDuplicateMutation = () => {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => adminService.rejectDuplicate(id),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: [...REVIEW_QUEUE_QUERY_KEY, 'counts'] }),
  });
};

export const useAuditFindingsQuery = (page: number, pageSize: number, filters: IAuditFilters = {}, enabled = true) =>
  useQuery({
    queryKey: [...REVIEW_QUEUE_QUERY_KEY, 'audit', filters, page],
    queryFn: () => adminService.listAuditFindings(queueQuery(filters, page, pageSize)),
    enabled,
    placeholderData: keepPreviousData,
    staleTime: Infinity,
    refetchOnWindowFocus: false,
  });

/** a gold product's open warnings, newest first; under the admin data key,
 *  so splitting, merging or settling one reloads them */
export const useGoldWarningsQuery = (product: string) =>
  useQuery({
    queryKey: [...ADMIN_DATA_QUERY_KEY, 'gold', product, 'warnings'],
    queryFn: () => adminService.listAuditFindings({ product, minScore: 0, sort: 'newest', limit: 50 }),
  });

export const useResolveAuditFindingMutation = () => {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ id, body }: { id: string; body: TResolveAuditFindingInput }) => adminService.resolveAuditFinding(id, body),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: [...REVIEW_QUEUE_QUERY_KEY, 'counts'] });
      // the gold list's tags and the product's own warnings
      queryClient.invalidateQueries({ queryKey: [...ADMIN_DATA_QUERY_KEY, 'gold'] });
    },
  });
};

export const useResolveListingCheckMutation = () => {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ silverProductId, body }: { silverProductId: string; body: TResolveListingCheckInput }) =>
      adminService.resolveListingCheck(silverProductId, body),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: [...REVIEW_QUEUE_QUERY_KEY, 'counts'] });
      invalidateCatalog(queryClient);
    },
  });
};

export const useHeldGoldQuery = (page: number, pageSize: number, filters: IQueueFilters = {}, enabled = true) =>
  useQuery({
    queryKey: [...REVIEW_QUEUE_QUERY_KEY, 'held-gold', filters, page],
    queryFn: () => adminService.listHeldGold(queueQuery(filters, page, pageSize)),
    enabled,
    placeholderData: keepPreviousData,
    staleTime: Infinity,
    refetchOnWindowFocus: false,
  });

export const useStoreHoursReviewQuery = (page: number, pageSize: number, filters: IQueueFilters = {}, enabled = true) =>
  useQuery({
    queryKey: [...REVIEW_QUEUE_QUERY_KEY, 'store-hours', filters, page],
    queryFn: () => adminService.listStoreHoursReview(queueQuery(filters, page, pageSize)),
    enabled,
    placeholderData: keepPreviousData,
    staleTime: Infinity,
    refetchOnWindowFocus: false,
  });

export const useTaxNumbersReviewQuery = (page: number, pageSize: number, enabled = true) =>
  useQuery({
    queryKey: [...REVIEW_QUEUE_QUERY_KEY, 'tax-numbers', page],
    queryFn: () => adminService.listTaxNumbersReview(queueQuery({}, page, pageSize)),
    enabled,
    placeholderData: keepPreviousData,
    staleTime: Infinity,
    refetchOnWindowFocus: false,
  });

export const useResolveTaxNumberMutation = () => {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (body: TResolveTaxNumberInput) => adminService.resolveTaxNumber(body),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: [...REVIEW_QUEUE_QUERY_KEY, 'counts'] }),
  });
};

export const useSetStoreHoursMutation = () => {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ storeId, body }: { storeId: string; body: TSetStoreHoursInput }) => adminService.setStoreHours(storeId, body),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: [...REVIEW_QUEUE_QUERY_KEY, 'counts'] });
      // the chain page shows the store's new hours at once
      queryClient.invalidateQueries({ queryKey: [...ADMIN_DATA_QUERY_KEY, 'chain-stores'] });
    },
  });
};

export const useImageSuggestionsQuery = (page: number, pageSize: number) =>
  useQuery({
    queryKey: [...REVIEW_QUEUE_QUERY_KEY, 'images', page],
    queryFn: () => adminService.listImageSuggestions(pageSize, page * pageSize),
    placeholderData: keepPreviousData,
    staleTime: Infinity,
    refetchOnWindowFocus: false,
  });

export const useBrokenImagesQuery = (page: number, pageSize: number, enabled: boolean) =>
  useQuery({
    queryKey: [...REVIEW_QUEUE_QUERY_KEY, 'brokenImages', page],
    queryFn: () => adminService.listBrokenImages(pageSize, page * pageSize),
    placeholderData: keepPreviousData,
    enabled,
    staleTime: Infinity,
    refetchOnWindowFocus: false,
  });

export const useMissingImagesQuery = (
  page: number,
  pageSize: number,
  department: TMissingImageDepartment | undefined,
  looseOnly: boolean,
  enabled: boolean,
) =>
  useQuery({
    queryKey: [...REVIEW_QUEUE_QUERY_KEY, 'missingImages', department ?? 'all', looseOnly, page],
    queryFn: () =>
      adminService.listMissingImages({
        department,
        looseOnly: looseOnly ? 'true' : 'false',
        limit: pageSize,
        offset: page * pageSize,
      }),
    placeholderData: keepPreviousData,
    enabled,
    staleTime: Infinity,
    refetchOnWindowFocus: false,
  });

// To review > Copyright: products with an image staged for replacing
export const useCopyrightImagesQuery = (page: number, pageSize: number, enabled: boolean) =>
  useQuery({
    queryKey: [...REVIEW_QUEUE_QUERY_KEY, 'copyrightImages', page],
    queryFn: () => adminService.listCopyrightImages(pageSize, page * pageSize),
    placeholderData: keepPreviousData,
    enabled,
    staleTime: Infinity,
    refetchOnWindowFocus: false,
  });

// To review > Photo checks: photos that may belong to a listing that left their product
export const useImageChecksQuery = (page: number, pageSize: number, enabled: boolean) =>
  useQuery({
    queryKey: [...REVIEW_QUEUE_QUERY_KEY, 'imageChecks', page],
    queryFn: () => adminService.listImageChecks(pageSize, page * pageSize),
    placeholderData: keepPreviousData,
    enabled,
    staleTime: Infinity,
    refetchOnWindowFocus: false,
  });

export const useDecideImageCheckMutation = () => {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ id, body }: { id: string; body: TDecideImageCheckInput }) => adminService.decideImageCheck(id, body),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: [...REVIEW_QUEUE_QUERY_KEY, 'counts'] });
      invalidateCatalog(queryClient);
    },
  });
};

// a staged image's replacement, its flag, or its removal moves the tab's count
const invalidateAfterImageFix = (queryClient: ReturnType<typeof useQueryClient>) => {
  queryClient.invalidateQueries({ queryKey: [...REVIEW_QUEUE_QUERY_KEY, 'counts'] });
  invalidateCatalog(queryClient);
};

export const useReplaceGoldImageMutation = () => {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ productId, imageId, file, sourceUrl }: { productId: string; imageId: string; file: File; sourceUrl?: string }) =>
      adminService.replaceGoldImage(productId, imageId, file, sourceUrl),
    onSuccess: () => invalidateAfterImageFix(queryClient),
  });
};

export const useFlagGoldImageMutation = () => {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ productId, imageId, body }: { productId: string; imageId: string; body: TFlagGoldImageInput }) =>
      adminService.flagGoldImage(productId, imageId, body),
    onSuccess: () => invalidateAfterImageFix(queryClient),
  });
};

export const useBrandImageSuggestionsQuery = (page: number, pageSize: number, enabled: boolean) =>
  useQuery({
    queryKey: [...REVIEW_QUEUE_QUERY_KEY, 'brand-images', page],
    queryFn: () => adminService.listBrandImageSuggestions(pageSize, page * pageSize),
    enabled,
    placeholderData: keepPreviousData,
    staleTime: Infinity,
    refetchOnWindowFocus: false,
  });

export const useDecideBrandImageSuggestionMutation = () => {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ id, body }: { id: string; body: TDecideBrandImageSuggestionInput }) =>
      adminService.decideBrandImageSuggestion(id, body),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: [...REVIEW_QUEUE_QUERY_KEY, 'counts'] });
      invalidateCatalog(queryClient);
    },
  });
};

export const useDecideImageSuggestionMutation = () => {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ id, body }: { id: string; body: TDecideImageSuggestionInput }) =>
      adminService.decideImageSuggestion(id, body),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: [...REVIEW_QUEUE_QUERY_KEY, 'counts'] });
      invalidateCatalog(queryClient);
    },
  });
};

export const useResolveSizeReviewMutation = () => {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ goldProductId, body }: { goldProductId: string; body: TResolveSizeReviewInput }) =>
      adminService.resolveSizeReview(goldProductId, body),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: [...REVIEW_QUEUE_QUERY_KEY, 'counts'] });
      invalidateCatalog(queryClient);
    },
  });
};

export const useResolveCategoryConflictMutation = () => {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ goldProductId, body }: { goldProductId: string; body: TResolveCategoryConflictInput }) =>
      adminService.resolveCategoryConflict(goldProductId, body),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: [...REVIEW_QUEUE_QUERY_KEY, 'counts'] });
      invalidateCatalog(queryClient);
    },
  });
};

export const useResolveProductNameMutation = () => {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ silverProductId, body }: { silverProductId: string; body: TResolveProductNameInput }) =>
      adminService.resolveProductName(silverProductId, body),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: [...REVIEW_QUEUE_QUERY_KEY, 'counts'] }),
  });
};

export const useResolveEnglishNameMutation = () => {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ silverProductId, body }: { silverProductId: string; body: TResolveEnglishNameInput }) =>
      adminService.resolveEnglishName(silverProductId, body),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: [...REVIEW_QUEUE_QUERY_KEY, 'counts'] }),
  });
};

const PIPELINE_RUNS_QUERY_KEY = ['pipeline-runs'];
// a running job changes its row as it goes: poll while the page is open
const RUNS_REFETCH_MS = 30_000;

/** a run table's chain and Failed only filters (ingest also: job, hide empty polls) */
export interface IRunsFilters {
  chain?: string;
  failedOnly?: boolean;
  job?: string;
  activeOnly?: boolean;
}

/** runs of the picked kinds (all when none) in one list, newest first */
export const useRunsQuery = (page: number, pageSize: number, filters: IRunsFilters, kinds: string[]) =>
  useQuery({
    queryKey: [...PIPELINE_RUNS_QUERY_KEY, 'all', filters, kinds, page],
    queryFn: () => adminService.listRuns({ ...filters, kinds, limit: pageSize, offset: page * pageSize }),
    placeholderData: keepPreviousData,
    refetchInterval: RUNS_REFETCH_MS,
  });

/** one day's per-chain board; today when `day` is left out */
export const useRunsDayQuery = (day?: string) =>
  useQuery({
    queryKey: [...PIPELINE_RUNS_QUERY_KEY, 'day', day ?? 'today'],
    queryFn: () => adminService.getRunsDay(day),
    placeholderData: keepPreviousData,
    refetchInterval: RUNS_REFETCH_MS,
  });

// a chain's stores in one ingest run, loaded when its row is opened; refreshed while it downloads
export const useIngestChainStoresQuery = (runId: string, chain: string, live: boolean) =>
  useQuery({
    queryKey: [...PIPELINE_RUNS_QUERY_KEY, 'chain-stores', runId, chain],
    queryFn: () => adminService.listIngestChainStores(runId, chain),
    placeholderData: keepPreviousData,
    refetchInterval: live ? 15_000 : false,
  });

// a run's items load when its card is opened
export const useSilverRunItemsQuery = (runId: string, page: number, pageSize: number, enabled: boolean) =>
  useQuery({
    queryKey: [...PIPELINE_RUNS_QUERY_KEY, 'silver-items', runId, page],
    queryFn: () => adminService.listSilverRunItems(runId, pageSize, page * pageSize),
    placeholderData: keepPreviousData,
    enabled,
  });

export const useGoldRunItemsQuery = (
  runId: string,
  page: number,
  pageSize: number,
  kind: string | undefined,
  enabled: boolean,
) =>
  useQuery({
    queryKey: [...PIPELINE_RUNS_QUERY_KEY, 'gold-items', runId, page, kind],
    queryFn: () => adminService.listGoldRunItems(runId, { limit: pageSize, offset: page * pageSize, kind }),
    placeholderData: keepPreviousData,
    enabled,
  });
