import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';

import type {
  GoldReviewModeEnum,
  QualityReviewLayerEnum,
  QualityReviewVerdictEnum,
  SilverReviewModeEnum,
} from '@smetka/shared-types';
import type {
  TAddGoldImageInput,
  TAttachAliasInput,
  TCreateBrandInput,
  TCreateManufacturerInput,
  TDecideImageSuggestionInput,
  TResolveBrandInput,
  TResolveCategoryConflictInput,
  TResolveEnglishNameInput,
  TResolveProductNameInput,
  TResolveSizeReviewInput,
  TResolveListingCheckInput,
  TOrderGoldImagesInput,
  TSetSaleTypeInput,
  TUpdateBrandInput,
  TUpdateChainInput,
  TUpdateManufacturerInput,
} from '@smetka/validation';

import * as adminService from '@/api/services/admin/admin.service';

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

export const useCatalogProductsQuery = (params: {
  categoryId?: string;
  subcategoryIds?: string[];
  search?: string;
  sizeValue?: number;
  sizeUnit?: string;
  minChains?: number;
  maxChains?: number;
  limit?: number;
  offset?: number;
}) =>
  useQuery({
    queryKey: [...CATALOG_PRODUCTS_QUERY_KEY, params],
    queryFn: () => adminService.listCatalogProducts(params),
    enabled:
      Boolean(params.categoryId) || Boolean(params.search) || params.sizeValue != null || params.minChains != null,
    placeholderData: keepPreviousData,
  });

export const useSearchUnmatchedQuery = (params: { chainId?: string; search?: string; limit?: number }) =>
  useQuery({
    queryKey: ['unmatched', params],
    queryFn: () => adminService.searchUnmatched(params),
    enabled: Boolean(params.search && params.search.length >= 2),
  });

const invalidateCatalog = (queryClient: ReturnType<typeof useQueryClient>) => {
  queryClient.invalidateQueries({ queryKey: CATALOG_PRODUCTS_QUERY_KEY });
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

export const useRemoveAliasMutation = () => {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ productId, aliasId }: { productId: string; aliasId: string }) =>
      adminService.removeProductAlias(productId, aliasId),
    onSuccess: () => invalidateCatalog(queryClient),
  });
};

// a gold product's images (upload, add by URL, reorder, delete); each
// returns the hydrated product, and the catalog list refetches
export const useUploadGoldImageMutation = () => {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ productId, file }: { productId: string; file: File }) =>
      adminService.uploadGoldImage(productId, file),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: CATALOG_PRODUCTS_QUERY_KEY });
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
      queryClient.invalidateQueries({ queryKey: CATALOG_PRODUCTS_QUERY_KEY });
      queryClient.invalidateQueries({ queryKey: QUALITY_REVIEW_QUERY_KEY });
    },
  });
};

export const useAttachAliasMutation = () => {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ productId, body }: { productId: string; body: TAttachAliasInput }) =>
      adminService.attachToProduct(productId, body),
    onSuccess: () => invalidateCatalog(queryClient),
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

export const useBrandsQuery = (params: {
  search?: string;
  checkRelatedProducts?: boolean;
  missingWebsite?: boolean;
  missingLogo?: boolean;
  missingImage?: boolean;
  logoPending?: boolean;
  limit?: number;
  offset?: number;
}) =>
  useQuery({
    queryKey: [...BRANDS_QUERY_KEY, params],
    queryFn: () => adminService.listBrands(params),
  });

export const useBrandsCountQuery = (params: {
  search?: string;
  checkRelatedProducts?: boolean;
  missingWebsite?: boolean;
  missingLogo?: boolean;
  missingImage?: boolean;
  logoPending?: boolean;
}) =>
  useQuery({
    queryKey: [...BRANDS_QUERY_KEY, 'count', params],
    queryFn: () => adminService.countBrands(params),
  });

export const useUpdateBrandMutation = () => {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ brandId, body }: { brandId: string; body: TUpdateBrandInput }) =>
      adminService.updateBrand(brandId, body),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: BRANDS_QUERY_KEY });
      queryClient.invalidateQueries({ queryKey: MANUFACTURERS_QUERY_KEY });
    },
  });
};

export const useUploadBrandLogoMutation = () => {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ brandId, file }: { brandId: string; file: File }) =>
      adminService.uploadBrandLogo(brandId, file),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: BRANDS_QUERY_KEY }),
  });
};

export const useUploadBrandImageMutation = () => {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ brandId, file }: { brandId: string; file: File }) =>
      adminService.uploadBrandImage(brandId, file),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: BRANDS_QUERY_KEY }),
  });
};

// lazy — only fetched once a BrandAdminCard's product list is expanded,
// same reasoning as useSimilarProductsQuery above (many cards render at
// once, this is a per-brand query).
export const useBrandProductsQuery = (brandId: string, expanded: boolean) =>
  useQuery({
    queryKey: ['brand-products', brandId],
    queryFn: () => adminService.getBrandProducts(brandId),
    enabled: expanded,
  });

export const useMergeBrandsMutation = () => {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ keeperBrandId, memberBrandIds }: { keeperBrandId: string; memberBrandIds: string[] }) =>
      adminService.mergeBrands(keeperBrandId, memberBrandIds),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: BRANDS_QUERY_KEY }),
  });
};

export const useCreateBrandMutation = () => {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (body: TCreateBrandInput) => adminService.createBrand(body),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: BRANDS_QUERY_KEY }),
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
    queryFn: () => adminService.listBrands({ search: search || undefined, limit: 20 }),
    enabled,
  });

export const useManufacturersQuery = (params: { search?: string; limit?: number; offset?: number }) =>
  useQuery({
    queryKey: [...MANUFACTURERS_QUERY_KEY, params],
    queryFn: () => adminService.listManufacturers(params),
  });

// lazy variant for the brand card's manufacturer picker — only fetched
// while that card's picker is open, same reasoning as useBrandSearchQuery.
export const useManufacturerSearchQuery = (search: string, enabled: boolean) =>
  useQuery({
    queryKey: [...MANUFACTURERS_QUERY_KEY, 'search', search],
    queryFn: () => adminService.listManufacturers({ search: search || undefined, limit: 20 }),
    enabled,
  });

// lazy — only fetched once a manufacturer's brand list is expanded
export const useManufacturerBrandsQuery = (manufacturerId: string, expanded: boolean) =>
  useQuery({
    queryKey: [...MANUFACTURERS_QUERY_KEY, 'brands', manufacturerId],
    queryFn: () => adminService.getManufacturerBrands(manufacturerId),
    enabled: expanded,
  });

// a brand's manufacturer shows on both pages, so both lists refresh
export const useCreateManufacturerMutation = () => {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (body: TCreateManufacturerInput) => adminService.createManufacturer(body),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: MANUFACTURERS_QUERY_KEY }),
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
    },
  });
};

export const useChainsQuery = () =>
  useQuery({
    queryKey: CHAINS_QUERY_KEY,
    queryFn: () => adminService.listChains(),
  });

export const useUpdateChainMutation = () => {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ chainId, body }: { chainId: string; body: TUpdateChainInput }) =>
      adminService.updateChain(chainId, body),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: CHAINS_QUERY_KEY }),
  });
};

export const useUploadChainLogoMutation = () => {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ chainId, file }: { chainId: string; file: File }) => adminService.uploadChainLogo(chainId, file),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: CHAINS_QUERY_KEY }),
  });
};

export const useUploadChainImageMutation = () => {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ chainId, file }: { chainId: string; file: File }) => adminService.uploadChainImage(chainId, file),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: CHAINS_QUERY_KEY }),
  });
};

// Review samples are random: a refetch would reshuffle the page under the
// reviewer, so they're fetched once and only replaced on "New sample"
// (refetch). Marking or unlinking updates the page locally instead.
export const useGoldReviewSampleQuery = (mode: GoldReviewModeEnum, chain?: string) =>
  useQuery({
    queryKey: [...QUALITY_REVIEW_QUERY_KEY, 'gold', mode, chain ?? 'all'],
    queryFn: () => adminService.sampleGoldForReview(mode, chain),
    staleTime: Infinity,
    refetchOnWindowFocus: false,
  });

export const useSilverReviewSampleQuery = (mode: SilverReviewModeEnum, chain?: string) =>
  useQuery({
    queryKey: [...QUALITY_REVIEW_QUERY_KEY, 'silver', mode, chain ?? 'all'],
    queryFn: () => adminService.sampleSilverForReview(mode, chain),
    staleTime: Infinity,
    refetchOnWindowFocus: false,
  });

export const useReviewCountsQuery = () =>
  useQuery({
    queryKey: [...QUALITY_REVIEW_QUERY_KEY, 'counts'],
    queryFn: () => adminService.getReviewCounts(),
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
    staleTime: Infinity,
    refetchOnWindowFocus: false,
  });

export const useEnglishNameReviewsQuery = (page: number, pageSize: number) =>
  useQuery({
    queryKey: [...REVIEW_QUEUE_QUERY_KEY, 'english-names', page],
    queryFn: () => adminService.listEnglishNameReviews(pageSize, page * pageSize),
    staleTime: Infinity,
    refetchOnWindowFocus: false,
  });

export const useProductNameReviewsQuery = (page: number, pageSize: number) =>
  useQuery({
    queryKey: [...REVIEW_QUEUE_QUERY_KEY, 'names', page],
    queryFn: () => adminService.listProductNameReviews(pageSize, page * pageSize),
    staleTime: Infinity,
    refetchOnWindowFocus: false,
  });

export const useSizeReviewsQuery = (page: number, pageSize: number) =>
  useQuery({
    queryKey: [...REVIEW_QUEUE_QUERY_KEY, 'sizes', page],
    queryFn: () => adminService.listSizeReviews(pageSize, page * pageSize),
    staleTime: Infinity,
    refetchOnWindowFocus: false,
  });

export const useListingChecksQuery = (page: number, pageSize: number) =>
  useQuery({
    queryKey: [...REVIEW_QUEUE_QUERY_KEY, 'listings', page],
    queryFn: () => adminService.listListingChecks(pageSize, page * pageSize),
    staleTime: Infinity,
    refetchOnWindowFocus: false,
  });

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

export const useHeldGoldQuery = (page: number, pageSize: number) =>
  useQuery({
    queryKey: [...REVIEW_QUEUE_QUERY_KEY, 'held-gold', page],
    queryFn: () => adminService.listHeldGold(pageSize, page * pageSize),
    staleTime: Infinity,
    refetchOnWindowFocus: false,
  });

export const useImageSuggestionsQuery = (page: number, pageSize: number) =>
  useQuery({
    queryKey: [...REVIEW_QUEUE_QUERY_KEY, 'images', page],
    queryFn: () => adminService.listImageSuggestions(pageSize, page * pageSize),
    staleTime: Infinity,
    refetchOnWindowFocus: false,
  });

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

export const useIngestRunsQuery = (page: number, pageSize: number, job?: string, activeOnly = false) =>
  useQuery({
    queryKey: [...PIPELINE_RUNS_QUERY_KEY, 'ingest', page, job, activeOnly],
    queryFn: () => adminService.listIngestRuns({ limit: pageSize, offset: page * pageSize, job, activeOnly }),
    refetchInterval: RUNS_REFETCH_MS,
  });

export const useSilverRunsQuery = (page: number, pageSize: number) =>
  useQuery({
    queryKey: [...PIPELINE_RUNS_QUERY_KEY, 'silver', page],
    queryFn: () => adminService.listSilverRuns(pageSize, page * pageSize),
    refetchInterval: RUNS_REFETCH_MS,
  });

export const useGoldRunsQuery = (page: number, pageSize: number) =>
  useQuery({
    queryKey: [...PIPELINE_RUNS_QUERY_KEY, 'gold', page],
    queryFn: () => adminService.listGoldRuns(pageSize, page * pageSize),
    refetchInterval: RUNS_REFETCH_MS,
  });

// a run's items load when its card is opened
export const useSilverRunItemsQuery = (runId: string, page: number, pageSize: number, enabled: boolean) =>
  useQuery({
    queryKey: [...PIPELINE_RUNS_QUERY_KEY, 'silver-items', runId, page],
    queryFn: () => adminService.listSilverRunItems(runId, pageSize, page * pageSize),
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
    enabled,
  });
