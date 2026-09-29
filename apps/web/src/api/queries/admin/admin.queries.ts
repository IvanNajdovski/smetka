import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';

import type { CategoryReviewKindEnum, MergeCandidateStatusEnum } from '@smetka/shared-types';
import type {
  TAttachAliasInput,
  TCreateBrandInput,
  TCreateManufacturerInput,
  TResolveBrandInput,
  TSetSaleTypeInput,
  TUpdateBrandInput,
  TUpdateChainInput,
  TUpdateManufacturerInput,
} from '@smetka/validation';

import * as adminService from '@/api/services/admin/admin.service';

const MERGE_CANDIDATES_QUERY_KEY = ['merge-candidates'];
const CATALOG_CATEGORIES_QUERY_KEY = ['catalog-categories'];
const CATALOG_PRODUCTS_QUERY_KEY = ['catalog-products'];
const CATEGORY_SUGGESTIONS_QUERY_KEY = ['category-suggestions'];
const BRANDS_QUERY_KEY = ['brands'];
const MANUFACTURERS_QUERY_KEY = ['manufacturers'];
const CATEGORY_REVIEW_CANDIDATES_QUERY_KEY = ['category-review-candidates'];
const UNRESOLVED_PRODUCTS_QUERY_KEY = ['unresolved-products'];
const CHAINS_QUERY_KEY = ['chains'];

export const useMergeCandidatesQuery = (status?: MergeCandidateStatusEnum) =>
  useQuery({
    queryKey: [...MERGE_CANDIDATES_QUERY_KEY, status ?? 'pending'],
    queryFn: () => adminService.listMergeCandidates(status),
  });

export const useApproveMergeCandidateMutation = () => {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({
      id,
      keeperProductId,
      memberProductIds,
    }: {
      id: string;
      keeperProductId: string;
      memberProductIds: string[];
    }) => adminService.approveMergeCandidate(id, keeperProductId, memberProductIds),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: MERGE_CANDIDATES_QUERY_KEY });
    },
  });
};

export const useRejectMergeCandidateMutation = () => {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => adminService.rejectMergeCandidate(id),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: MERGE_CANDIDATES_QUERY_KEY });
    },
  });
};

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
  limit?: number;
  offset?: number;
}) =>
  useQuery({
    queryKey: [...CATALOG_PRODUCTS_QUERY_KEY, params],
    queryFn: () => adminService.listCatalogProducts(params),
    enabled: Boolean(params.categoryId) || Boolean(params.search) || params.sizeValue != null,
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

export const useCategoryReviewCandidatesQuery = (status?: MergeCandidateStatusEnum) =>
  useQuery({
    queryKey: [...CATEGORY_REVIEW_CANDIDATES_QUERY_KEY, status ?? 'pending'],
    queryFn: () => adminService.listCategoryReviewCandidates(status),
  });

export const useApproveCategoryReviewCandidateMutation = () => {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => adminService.approveCategoryReviewCandidate(id),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: CATEGORY_REVIEW_CANDIDATES_QUERY_KEY }),
  });
};

export const useBulkApproveCategoryReviewCandidatesMutation = () => {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (kind: CategoryReviewKindEnum) => adminService.bulkApproveCategoryReviewCandidates(kind),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: CATEGORY_REVIEW_CANDIDATES_QUERY_KEY }),
  });
};

export const useRejectCategoryReviewCandidateMutation = () => {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => adminService.rejectCategoryReviewCandidate(id),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: CATEGORY_REVIEW_CANDIDATES_QUERY_KEY }),
  });
};

export const useCreateBrandMutation = () => {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (body: TCreateBrandInput) => adminService.createBrand(body),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: BRANDS_QUERY_KEY }),
  });
};

export const useUnresolvedProductsQuery = (params: {
  kind: 'brand' | 'saleType';
  categoryId?: string;
  chainId?: string;
  search?: string;
  limit?: number;
  offset?: number;
}) =>
  useQuery({
    queryKey: [...UNRESOLVED_PRODUCTS_QUERY_KEY, params],
    queryFn: () => adminService.listUnresolvedProducts(params),
  });

export const useResolveBrandMutation = () => {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ productId, body }: { productId: string; body: TResolveBrandInput }) =>
      adminService.resolveBrand(productId, body),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: UNRESOLVED_PRODUCTS_QUERY_KEY }),
  });
};

export const useSetSaleTypeMutation = () => {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ productId, body }: { productId: string; body: TSetSaleTypeInput }) =>
      adminService.setSaleType(productId, body),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: UNRESOLVED_PRODUCTS_QUERY_KEY }),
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
