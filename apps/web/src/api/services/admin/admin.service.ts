import type { MergeCandidateStatusEnum } from '@smetka/shared-types';
import type { TAttachAliasInput, TUpdateBrandInput } from '@smetka/validation';

import { apiClient } from '@/api/api-client';

export const listMergeCandidates = (status?: MergeCandidateStatusEnum) =>
  apiClient.listMergeCandidates(status);

export const approveMergeCandidate = (id: string, keeperProductId: string, memberProductIds: string[]) =>
  apiClient.approveMergeCandidate(id, keeperProductId, memberProductIds);

export const rejectMergeCandidate = (id: string) => apiClient.rejectMergeCandidate(id);

export const listCatalogCategories = () => apiClient.listCatalogCategories();

export const getCategorySuggestions = (categoryId: string) => apiClient.getCategorySuggestions(categoryId);

export const getSimilarProducts = (productId: string) => apiClient.getSimilarProducts(productId);

export const listCatalogProducts = (params: {
  categoryId?: string;
  subcategoryIds?: string[];
  search?: string;
  sizeValue?: number;
  sizeUnit?: string;
  limit?: number;
  offset?: number;
}) => apiClient.listCatalogProducts(params);

export const searchUnmatched = (params: { chainId?: string; search?: string; limit?: number }) =>
  apiClient.searchUnmatched(params);

export const removeProductAlias = (productId: string, aliasId: string) =>
  apiClient.removeProductAlias(productId, aliasId);

export const attachToProduct = (productId: string, body: TAttachAliasInput) =>
  apiClient.attachToProduct(productId, body);

export const mergeProducts = (keeperProductId: string, memberProductIds: string[]) =>
  apiClient.mergeProducts(keeperProductId, memberProductIds);

export const assignCategory = (productId: string, categoryId: string) =>
  apiClient.assignCategory(productId, categoryId);

export const listBrands = (params: {
  search?: string;
  checkRelatedProducts?: boolean;
  missingWebsite?: boolean;
  missingLogo?: boolean;
  missingImage?: boolean;
  limit?: number;
  offset?: number;
}) => apiClient.listBrands(params);

export const countBrands = (params: {
  search?: string;
  checkRelatedProducts?: boolean;
  missingWebsite?: boolean;
  missingLogo?: boolean;
  missingImage?: boolean;
}) => apiClient.countBrands(params);

export const updateBrand = (brandId: string, body: TUpdateBrandInput) => apiClient.updateBrand(brandId, body);

export const uploadBrandLogo = (brandId: string, file: File) => apiClient.uploadBrandLogo(brandId, file);

export const uploadBrandImage = (brandId: string, file: File) => apiClient.uploadBrandImage(brandId, file);

export const getBrandProducts = (brandId: string) => apiClient.getBrandProducts(brandId);

export const mergeBrands = (keeperBrandId: string, memberBrandIds: string[]) =>
  apiClient.mergeBrands(keeperBrandId, memberBrandIds);

export const listCategoryReviewCandidates = (status?: MergeCandidateStatusEnum) =>
  apiClient.listCategoryReviewCandidates(status);

export const approveCategoryReviewCandidate = (id: string) => apiClient.approveCategoryReviewCandidate(id);

export const rejectCategoryReviewCandidate = (id: string) => apiClient.rejectCategoryReviewCandidate(id);
