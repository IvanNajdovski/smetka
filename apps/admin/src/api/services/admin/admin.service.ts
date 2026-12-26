import type {
  QualityReviewLayerEnum,
  QualityReviewVerdictEnum,
  SilverReviewModeEnum,
} from '@smetka/shared-types';
import type {
  TAddGoldImageInput,
  TAttachAliasInput,
  TAuditFindingsQueryInput,
  TResolveAuditFindingInput,
  TCreateBrandInput,
  TCreateManufacturerInput,
  TDecideImageCheckInput,
  TDecideImageSuggestionInput,
  TDecideBrandImageSuggestionInput,
  TFlagGoldImageInput,
  TMissingImagesQueryInput,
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
  TAllRunsQueryInput,
} from '@smetka/validation';

import { apiClient } from '@/api/api-client';

export const listCatalogCategories = () => apiClient.listCatalogCategories();

export const getCategorySuggestions = (categoryId: string) => apiClient.getCategorySuggestions(categoryId);

export const getSimilarProducts = (productId: string) => apiClient.getSimilarProducts(productId);

export const listCatalogProducts = (params: {
  categoryId?: string;
  subcategoryIds?: string[];
  search?: string;
  sizeValue?: number;
  sizeUnit?: string;
  minChains?: number;
  maxChains?: number;
  limit?: number;
  offset?: number;
}) => apiClient.listCatalogProducts(params);

export const searchUnmatched = (params: { chainId?: string; search?: string; limit?: number }) =>
  apiClient.searchUnmatched(params);

export const uploadGoldImage = (productId: string, file: File, sourceUrl?: string, shows?: string) =>
  apiClient.uploadGoldImage(productId, file, sourceUrl, shows);

export const addGoldImageUrl = (productId: string, body: TAddGoldImageInput) =>
  apiClient.addGoldImageUrl(productId, body);

export const orderGoldImages = (productId: string, body: TOrderGoldImagesInput) =>
  apiClient.orderGoldImages(productId, body);

export const deleteGoldImage = (productId: string, imageId: string) => apiClient.deleteGoldImage(productId, imageId);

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
  logoPending?: boolean;
  limit?: number;
  offset?: number;
}) => apiClient.listBrands(params);

export const countBrands = (params: {
  search?: string;
  checkRelatedProducts?: boolean;
  missingWebsite?: boolean;
  missingLogo?: boolean;
  missingImage?: boolean;
  logoPending?: boolean;
}) => apiClient.countBrands(params);

export const updateBrand = (brandId: string, body: TUpdateBrandInput) => apiClient.updateBrand(brandId, body);

export const addBrandDistributor = (brandId: string, body: TAddBrandDistributorInput) =>
  apiClient.addBrandDistributor(brandId, body);

export const removeBrandDistributor = (brandId: string, distributorId: string) =>
  apiClient.removeBrandDistributor(brandId, distributorId);

export const uploadBrandLogo = (brandId: string, file: File) => apiClient.uploadBrandLogo(brandId, file);

export const uploadBrandImage = (brandId: string, file: File) => apiClient.uploadBrandImage(brandId, file);

export const getBrandProducts = (brandId: string, limit?: number, offset?: number) =>
  apiClient.getBrandProducts(brandId, limit, offset);

export const mergeBrands = (keeperBrandId: string, memberBrandIds: string[]) =>
  apiClient.mergeBrands(keeperBrandId, memberBrandIds);

export const createBrand = (body: TCreateBrandInput) => apiClient.createBrand(body);

export const listManufacturers = (params: { search?: string; limit?: number; offset?: number }) =>
  apiClient.listManufacturers(params);

export const createManufacturer = (body: TCreateManufacturerInput) => apiClient.createManufacturer(body);

export const updateManufacturer = (manufacturerId: string, body: TUpdateManufacturerInput) =>
  apiClient.updateManufacturer(manufacturerId, body);

export const uploadManufacturerLogo = (manufacturerId: string, file: File) =>
  apiClient.uploadManufacturerLogo(manufacturerId, file);

export const getManufacturerBrands = (manufacturerId: string, limit?: number, offset?: number) =>
  apiClient.getManufacturerBrands(manufacturerId, limit, offset);

export const resolveBrand = (productId: string, body: TResolveBrandInput) => apiClient.resolveBrand(productId, body);

export const setSaleType = (productId: string, body: TSetSaleTypeInput) => apiClient.setSaleType(productId, body);

export const listChains = () => apiClient.listChains();

export const updateChain = (chainId: string, body: TUpdateChainInput) => apiClient.updateChain(chainId, body);

export const queueChainIngest = (chainId: string) => apiClient.queueChainIngest(chainId);
export const stopChainIngest = (chainId: string) => apiClient.stopChainIngest(chainId);

export const uploadChainLogo = (chainId: string, file: File) => apiClient.uploadChainLogo(chainId, file);


export const sampleSilverForReview = (mode: SilverReviewModeEnum, chain?: string, limit?: number, offset?: number, search?: string) =>
  apiClient.sampleSilverForReview(mode, chain, limit, offset, search);

export const markReviewed = (
  layer: QualityReviewLayerEnum,
  productId: string,
  verdict: QualityReviewVerdictEnum,
  note?: string,
) => apiClient.markReviewed(layer, productId, verdict, note);

export const setSilverCategory = (silverProductId: string, categoryId: string) =>
  apiClient.setSilverCategory(silverProductId, categoryId);

export const getReviewQueueCounts = () => apiClient.getReviewQueueCounts();

export const listCategoryConflicts = (limit?: number, offset?: number) => apiClient.listCategoryConflicts(limit, offset);

export const resolveCategoryConflict = (goldProductId: string, body: TResolveCategoryConflictInput) =>
  apiClient.resolveCategoryConflict(goldProductId, body);

export const listEnglishNameReviews = (query: TReviewQueueQueryInput) => apiClient.listEnglishNameReviews(query);

export const resolveEnglishName = (silverProductId: string, body: TResolveEnglishNameInput) =>
  apiClient.resolveEnglishName(silverProductId, body);

export const listProductNameReviews = (query: TReviewQueueQueryInput) => apiClient.listProductNameReviews(query);

export const resolveProductName = (silverProductId: string, body: TResolveProductNameInput) =>
  apiClient.resolveProductName(silverProductId, body);

export const listSizeReviews = (limit?: number, offset?: number) => apiClient.listSizeReviews(limit, offset);

export const resolveSizeReview = (goldProductId: string, body: TResolveSizeReviewInput) =>
  apiClient.resolveSizeReview(goldProductId, body);

export const listListingChecks = (query: TReviewQueueQueryInput) => apiClient.listListingChecks(query);
export const listDuplicates = (query: TReviewQueueQueryInput) =>
  apiClient.listPendingMergeCandidates(query.limit, query.offset, query.search, query.chain);
export const approveDuplicate = (id: string, keeperProductId: string, memberProductIds: string[]) =>
  apiClient.approveMergeCandidate(id, keeperProductId, memberProductIds);
export const rejectDuplicate = (id: string) => apiClient.rejectMergeCandidate(id);

export const listAuditFindings = (query: TAuditFindingsQueryInput) => apiClient.listAuditFindings(query);
export const resolveAuditFinding = (id: string, body: TResolveAuditFindingInput) => apiClient.resolveAuditFinding(id, body);

export const resolveListingCheck = (silverProductId: string, body: TResolveListingCheckInput) =>
  apiClient.resolveListingCheck(silverProductId, body);

export const listHeldGold = (query: TReviewQueueQueryInput) => apiClient.listHeldGold(query);
export const listTaxNumbersReview = (query: TReviewQueueQueryInput) => apiClient.listTaxNumbersReview(query);
export const resolveTaxNumber = (body: TResolveTaxNumberInput) => apiClient.resolveTaxNumber(body);
export const listStoreHoursReview = (query: TReviewQueueQueryInput) => apiClient.listStoreHoursReview(query);
export const setStoreHours = (storeId: string, body: TSetStoreHoursInput) => apiClient.setStoreHours(storeId, body);

export const listImageSuggestions = (limit?: number, offset?: number) => apiClient.listImageSuggestions(limit, offset);
export const listCopyrightImages = (limit?: number, offset?: number) => apiClient.listCopyrightImages(limit, offset);
export const listImageChecks = (limit?: number, offset?: number) => apiClient.listImageChecks(limit, offset);
export const decideImageCheck = (id: string, body: TDecideImageCheckInput) => apiClient.decideImageCheck(id, body);
export const replaceGoldImage = (productId: string, imageId: string, file: File, sourceUrl?: string) =>
  apiClient.replaceGoldImage(productId, imageId, file, sourceUrl);
export const flagGoldImage = (productId: string, imageId: string, body: TFlagGoldImageInput) =>
  apiClient.flagGoldImage(productId, imageId, body);
export const listMissingImages = (query: TMissingImagesQueryInput) => apiClient.listMissingImages(query);
export const listBrokenImages = (limit: number, offset: number) => apiClient.listBrokenImages(limit, offset);

export const decideImageSuggestion = (id: string, body: TDecideImageSuggestionInput) =>
  apiClient.decideImageSuggestion(id, body);

export const listBrandImageSuggestions = (limit?: number, offset?: number) =>
  apiClient.listBrandImageSuggestions(limit, offset);
export const decideBrandImageSuggestion = (id: string, body: TDecideBrandImageSuggestionInput) =>
  apiClient.decideBrandImageSuggestion(id, body);

export const listRuns = (opts: TAllRunsQueryInput) => apiClient.listRuns(opts);
export const getRunsDay = (day?: string) => apiClient.getRunsDay(day);

export const listIngestChainStores = (runId: string, chain: string) => apiClient.listIngestChainStores(runId, chain);

export const listSilverRunItems = (runId: string, limit?: number, offset?: number) =>
  apiClient.listSilverRunItems(runId, limit, offset);

export const listGoldRunItems = (runId: string, opts: { limit?: number; offset?: number; kind?: string }) =>
  apiClient.listGoldRunItems(runId, opts);
