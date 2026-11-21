import type {
  IBrandPage,
  IChainPage,
  ISitemapEntries,
  IProductPage,
  IAppUser,
  IBrand,
  IBrandProduct,
  IChain,
  ICategoryReviewCandidate,
  ICategoryTreeNode,
  IGoldCategorySuggestion,
  IGoldProductPage,
  IGoldProductWithMembers,
  IManufacturer,
  IMergeCandidateWithMembers,
  IProductAliasWithChain,
  IReceipt,
  IReceiptPage,
  IReceiptLineSuggestion,
  IReceiptLineWithProduct,
  IReceiptWithLines,
  ISpendingSummary,
  ISimilarGoldProduct,
  IUnresolvedProduct,
  IReviewGoldProduct,
  IReviewSilverProduct,
  ICategoryConflict,
  IEnglishNameReview,
  IProductNameReview,
  IReviewQueueCounts,
  ISizeReview,
  IHeldGold,
  IGoldImageSuggestionGroup,
  IListingCheck,
  ILandingDeals,
  ILandingDealsPage,
  ILandingHero,
  ILandingProductsPage,
  CategoryReviewKindEnum,
  GoldReviewModeEnum,
  MergeCandidateStatusEnum,
  QualityReviewLayerEnum,
  QualityReviewVerdictEnum,
  SilverReviewModeEnum,
  IGoldRun,
  IGoldRunItem,
  IIngestRun,
  ISilverRun,
  ISilverRunItem,
} from '@smetka/shared-types';
import type {
  TAttachAliasInput,
  TCreateBrandInput,
  TCreateManufacturerInput,
  TListReceiptsQueryInput,
  TLoginInput,
  TRegisterInput,
  TResolveBrandInput,
  TResolveCategoryConflictInput,
  TResolveEnglishNameInput,
  TResolveProductNameInput,
  TResolveSizeReviewInput,
  TDecideImageSuggestionInput,
  TResolveListingCheckInput,
  TSetSaleTypeInput,
  TAddGoldImageInput,
  TOrderGoldImagesInput,
  TUpdateBrandInput,
  TUpdateChainInput,
  TUpdateManufacturerInput,
  TMatchReceiptLineInput,
  TUploadReceiptInput,
  TLandingProductsQuery,
  TLandingDealsQuery,
} from '@smetka/validation';

export interface IApiClientOptions {
  baseUrl: string;
  /** Called on every request; return undefined for no auth header. */
  getAuthToken?: () => string | undefined | Promise<string | undefined>;
}

export class ApiError extends Error {
  constructor(
    public readonly status: number,
    public readonly body: unknown,
  ) {
    super(`API request failed with status ${status}`);
  }
}

export class ApiClient {
  constructor(private readonly options: IApiClientOptions) {}

  private async request<T>(path: string, init?: RequestInit): Promise<T> {
    const token = await this.options.getAuthToken?.();
    const res = await fetch(`${this.options.baseUrl}${path}`, {
      ...init,
      headers: {
        // only set for a real body — Fastify's JSON body parser rejects an
        // empty body sent with this header (real bug found live 2026-09-02
        // on the first-ever bodyless POST through this client, rejecting a
        // merge candidate: "Body cannot be empty when content-type is set
        // to 'application/json'"). Every prior POST call happened to always
        // have a body, so this was latent until now.
        ...(init?.body !== undefined ? { 'Content-Type': 'application/json' } : {}),
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
        ...init?.headers,
      },
    });

    if (!res.ok) {
      const body = await res.json().catch(() => undefined);
      throw new ApiError(res.status, body);
    }

    if (res.status === 204) {
      return undefined as T;
    }
    return res.json() as Promise<T>;
  }

  get<T>(path: string): Promise<T> {
    return this.request<T>(path, { method: 'GET' });
  }

  post<T>(path: string, body?: unknown): Promise<T> {
    return this.request<T>(path, {
      method: 'POST',
      body: body ? JSON.stringify(body) : undefined,
    });
  }

  patch<T>(path: string, body?: unknown): Promise<T> {
    return this.request<T>(path, {
      method: 'PATCH',
      body: body ? JSON.stringify(body) : undefined,
    });
  }

  delete<T>(path: string): Promise<T> {
    return this.request<T>(path, { method: 'DELETE' });
  }

  health(): Promise<{ status: string }> {
    return this.get('/health');
  }

  /** public, no auth: the web home page's chain carousel */
  getLandingHero(): Promise<ILandingHero> {
    return this.get('/landing/hero');
  }

  /** public: the deals section's quick filters and the deal count */
  getLandingDeals(): Promise<ILandingDeals> {
    return this.get('/landing/deals');
  }

  /** public: one page of today's deals, optionally one department */
  getLandingDealsPage(query: Partial<TLandingDealsQuery> = {}): Promise<ILandingDealsPage> {
    const params = new URLSearchParams();
    for (const [key, value] of Object.entries(query)) {
      if (value !== undefined) params.set(key, String(value));
    }
    const qs = params.toString();
    return this.get(`/landing/deals/page${qs ? `?${qs}` : ''}`);
  }

  /** public: every comparable product, one page; optionally one department
   *  and/or the products one chain sells */
  getLandingProducts(query: Partial<TLandingProductsQuery> = {}): Promise<ILandingProductsPage> {
    const params = new URLSearchParams();
    for (const [key, value] of Object.entries(query)) {
      if (value !== undefined) params.set(key, String(value));
    }
    const qs = params.toString();
    return this.get(`/landing/products${qs ? `?${qs}` : ''}`);
  }

  /** public: a brand page's header (brand, manufacturer, categories, similar brands) */
  getBrandPage(id: string): Promise<IBrandPage> {
    return this.get(`/landing/brands/${encodeURIComponent(id)}`);
  }

  /** public: every product, brand and chain page, for sitemap.xml */
  getSitemapEntries(): Promise<ISitemapEntries> {
    return this.get('/landing/sitemap');
  }

  /** public: a chain's page (its hero highlights, flyers and stores) */
  getChainPage(slug: string): Promise<IChainPage> {
    return this.get(`/landing/chains/${encodeURIComponent(slug)}`);
  }

  /** public: one released product with its prices, diet facts and ingredients */
  getProductPage(id: string): Promise<IProductPage> {
    return this.get(`/landing/products/${encodeURIComponent(id)}`);
  }

  /** the user's followed products, priced like the compare list, one page */
  getWatchlistProducts(query: Partial<TLandingProductsQuery> = {}): Promise<ILandingProductsPage> {
    const params = new URLSearchParams();
    for (const [key, value] of Object.entries(query)) {
      if (value !== undefined) params.set(key, String(value));
    }
    const qs = params.toString();
    return this.get(`/watchlist/products${qs ? `?${qs}` : ''}`);
  }

  /** the gold product ids on the user's watchlist (not muted) */
  getWatchlistIds(): Promise<string[]> {
    return this.get('/watchlist/ids');
  }

  /** adds a gold product to the user's watchlist (a heart on a product card) */
  followProduct(goldProductId: string): Promise<{ goldProductId: string; muted: boolean }> {
    return this.post(`/watchlist/${goldProductId}`);
  }

  /** takes it off the watchlist (purchase history is kept) */
  unfollowProduct(goldProductId: string): Promise<unknown> {
    return this.delete(`/watchlist/${goldProductId}`);
  }

  register(input: TRegisterInput): Promise<IAppUser> {
    return this.post('/auth/register', input);
  }

  login(input: TLoginInput): Promise<{ accessToken: string }> {
    return this.post('/auth/login', input);
  }

  getMe(): Promise<IAppUser> {
    return this.get('/auth/me');
  }

  /** Raw QR bytes (base64) + OCR lines; the server parses both. Check `parseStatus` on the result — only `ok` is a usable receipt. */
  uploadReceipt(input: TUploadReceiptInput): Promise<IReceipt> {
    return this.post('/receipts', input);
  }

  listReceipts(params: TListReceiptsQueryInput = {}): Promise<IReceiptPage> {
    const query = new URLSearchParams();
    if (params.limit != null) query.set('limit', String(params.limit));
    if (params.offset != null) query.set('offset', String(params.offset));
    const qs = query.toString();
    return this.get(`/receipts${qs ? `?${qs}` : ''}`);
  }

  getReceipt(receiptId: string): Promise<IReceiptWithLines> {
    return this.get(`/receipts/${encodeURIComponent(receiptId)}`);
  }

  /** Listings an unmatched line could be (the register cut its name short), closest price first. */
  getReceiptLineSuggestions(receiptId: string, lineId: string): Promise<IReceiptLineSuggestion[]> {
    return this.get(
      `/receipts/${encodeURIComponent(receiptId)}/lines/${encodeURIComponent(lineId)}/suggestions`,
    );
  }

  /** The user's pick from the suggestions: the line gets that product, and the chain's code on the receipt is learned. */
  matchReceiptLine(
    receiptId: string,
    lineId: string,
    input: TMatchReceiptLineInput,
  ): Promise<IReceiptLineWithProduct> {
    return this.post(
      `/receipts/${encodeURIComponent(receiptId)}/lines/${encodeURIComponent(lineId)}/match`,
      input,
    );
  }

  getSpendingSummary(): Promise<ISpendingSummary> {
    return this.get('/receipts/spending');
  }

  listMergeCandidates(status?: MergeCandidateStatusEnum): Promise<IMergeCandidateWithMembers[]> {
    const query = status ? `?status=${status}` : '';
    return this.get(`/admin/merge-candidates${query}`);
  }

  approveMergeCandidate(
    id: string,
    keeperProductId: string,
    memberProductIds: string[],
  ): Promise<{ id: string; status: MergeCandidateStatusEnum; keeperProductId: string }> {
    return this.post(`/admin/merge-candidates/${id}/approve`, { keeperProductId, memberProductIds });
  }

  rejectMergeCandidate(id: string): Promise<{ id: string; status: MergeCandidateStatusEnum }> {
    return this.post(`/admin/merge-candidates/${id}/reject`);
  }

  getProductAliases(productId: string): Promise<IProductAliasWithChain[]> {
    return this.get(`/admin/merge-candidates/products/${productId}/aliases`);
  }

  listCatalogCategories(): Promise<ICategoryTreeNode[]> {
    return this.get('/admin/catalog/categories');
  }

  getCategorySuggestions(categoryId: string): Promise<IGoldCategorySuggestion[]> {
    return this.get(`/admin/catalog/categories/${categoryId}/suggestions`);
  }

  getSimilarProducts(productId: string): Promise<ISimilarGoldProduct[]> {
    return this.get(`/admin/catalog/products/${productId}/similar`);
  }

  listCatalogProducts(params: {
    categoryId?: string;
    subcategoryIds?: string[];
    search?: string;
    sizeValue?: number;
    sizeUnit?: string;
    minChains?: number;
    maxChains?: number;
    limit?: number;
    offset?: number;
  }): Promise<IGoldProductPage> {
    const query = new URLSearchParams();
    if (params.categoryId) query.set('categoryId', params.categoryId);
    if (params.subcategoryIds && params.subcategoryIds.length > 0) {
      query.set('subcategoryIds', params.subcategoryIds.join(','));
    }
    if (params.search) query.set('search', params.search);
    if (params.sizeValue != null) query.set('sizeValue', String(params.sizeValue));
    if (params.sizeUnit) query.set('sizeUnit', params.sizeUnit);
    if (params.minChains != null) query.set('minChains', String(params.minChains));
    if (params.maxChains != null) query.set('maxChains', String(params.maxChains));
    if (params.limit != null) query.set('limit', String(params.limit));
    if (params.offset != null) query.set('offset', String(params.offset));
    const qs = query.toString();
    return this.get(`/admin/catalog/products${qs ? `?${qs}` : ''}`);
  }

  searchUnmatched(params: { chainId?: string; search?: string; limit?: number }): Promise<
    { chainId: string; chainSlug: string; rawString: string }[]
  > {
    const query = new URLSearchParams();
    if (params.chainId) query.set('chainId', params.chainId);
    if (params.search) query.set('search', params.search);
    if (params.limit != null) query.set('limit', String(params.limit));
    const qs = query.toString();
    return this.get(`/admin/catalog/unmatched${qs ? `?${qs}` : ''}`);
  }

  removeProductAlias(productId: string, aliasId: string): Promise<IGoldProductWithMembers> {
    return this.delete(`/admin/catalog/products/${productId}/aliases/${aliasId}`);
  }

  // same multipart-bypass reasoning as uploadBrandAsset below.
  async uploadGoldImage(productId: string, file: File): Promise<IGoldProductWithMembers> {
    const token = await this.options.getAuthToken?.();
    const form = new FormData();
    form.append('file', file);
    const res = await fetch(`${this.options.baseUrl}/admin/catalog/products/${productId}/images`, {
      method: 'POST',
      headers: token ? { Authorization: `Bearer ${token}` } : undefined,
      body: form,
    });
    if (!res.ok) {
      const body = await res.json().catch(() => undefined);
      throw new ApiError(res.status, body);
    }
    return res.json() as Promise<IGoldProductWithMembers>;
  }

  addGoldImageUrl(productId: string, body: TAddGoldImageInput): Promise<IGoldProductWithMembers> {
    return this.post(`/admin/catalog/products/${productId}/images/url`, body);
  }

  orderGoldImages(productId: string, body: TOrderGoldImagesInput): Promise<IGoldProductWithMembers> {
    return this.patch(`/admin/catalog/products/${productId}/images/order`, body);
  }

  deleteGoldImage(productId: string, imageId: string): Promise<IGoldProductWithMembers> {
    return this.delete(`/admin/catalog/products/${productId}/images/${imageId}`);
  }

  attachToProduct(productId: string, body: TAttachAliasInput): Promise<IGoldProductWithMembers> {
    return this.post(`/admin/catalog/products/${productId}/aliases`, body);
  }

  mergeProducts(keeperProductId: string, memberProductIds: string[]): Promise<{ keeperProductId: string }> {
    return this.post('/admin/catalog/products/merge', { keeperProductId, memberProductIds });
  }

  assignCategory(productId: string, categoryId: string): Promise<IGoldProductWithMembers> {
    return this.patch(`/admin/catalog/products/${productId}/category`, { categoryId });
  }

  listBrands(params: {
    search?: string;
    checkRelatedProducts?: boolean;
    missingWebsite?: boolean;
    missingLogo?: boolean;
    missingImage?: boolean;
    logoPending?: boolean;
    limit?: number;
    offset?: number;
  }): Promise<IBrand[]> {
    const query = new URLSearchParams();
    if (params.search) query.set('search', params.search);
    if (params.checkRelatedProducts) query.set('checkRelatedProducts', 'true');
    if (params.missingWebsite) query.set('missingWebsite', 'true');
    if (params.missingLogo) query.set('missingLogo', 'true');
    if (params.missingImage) query.set('missingImage', 'true');
    if (params.logoPending) query.set('logoPending', 'true');
    if (params.limit != null) query.set('limit', String(params.limit));
    if (params.offset != null) query.set('offset', String(params.offset));
    const qs = query.toString();
    return this.get(`/admin/catalog/brands${qs ? `?${qs}` : ''}`);
  }

  countBrands(params: {
    search?: string;
    checkRelatedProducts?: boolean;
    missingWebsite?: boolean;
    missingLogo?: boolean;
    missingImage?: boolean;
    logoPending?: boolean;
  }): Promise<{ count: number }> {
    const query = new URLSearchParams();
    if (params.search) query.set('search', params.search);
    if (params.checkRelatedProducts) query.set('checkRelatedProducts', 'true');
    if (params.missingWebsite) query.set('missingWebsite', 'true');
    if (params.missingLogo) query.set('missingLogo', 'true');
    if (params.missingImage) query.set('missingImage', 'true');
    if (params.logoPending) query.set('logoPending', 'true');
    const qs = query.toString();
    return this.get(`/admin/catalog/brands/count${qs ? `?${qs}` : ''}`);
  }

  updateBrand(brandId: string, body: TUpdateBrandInput): Promise<IBrand> {
    return this.patch(`/admin/catalog/brands/${brandId}`, body);
  }

  getBrandProducts(brandId: string): Promise<IBrandProduct[]> {
    return this.get(`/admin/catalog/brands/${brandId}/products`);
  }

  mergeBrands(keeperBrandId: string, memberBrandIds: string[]): Promise<IBrand> {
    return this.post('/admin/catalog/brands/merge', { keeperBrandId, memberBrandIds });
  }

  // bypasses request()'s own JSON Content-Type header on purpose — a
  // multipart upload needs the browser to set its own Content-Type with
  // the form boundary; setting it manually here would break that.
  /** "limit=..&offset=.." for the paged admin queues (empty when neither) */
  private page(limit?: number, offset?: number): string {
    const query = new URLSearchParams();
    if (limit) query.set('limit', String(limit));
    if (offset) query.set('offset', String(offset));
    return query.toString();
  }

  private async uploadBrandAsset(brandId: string, file: File, path: 'logo' | 'image'): Promise<IBrand> {
    const token = await this.options.getAuthToken?.();
    const form = new FormData();
    form.append('file', file);
    const res = await fetch(`${this.options.baseUrl}/admin/catalog/brands/${brandId}/${path}`, {
      method: 'POST',
      headers: token ? { Authorization: `Bearer ${token}` } : undefined,
      body: form,
    });
    if (!res.ok) {
      const body = await res.json().catch(() => undefined);
      throw new ApiError(res.status, body);
    }
    return res.json() as Promise<IBrand>;
  }

  uploadBrandLogo(brandId: string, file: File): Promise<IBrand> {
    return this.uploadBrandAsset(brandId, file, 'logo');
  }

  uploadBrandImage(brandId: string, file: File): Promise<IBrand> {
    return this.uploadBrandAsset(brandId, file, 'image');
  }

  listCategoryReviewCandidates(
    status?: MergeCandidateStatusEnum,
    kind?: CategoryReviewKindEnum,
  ): Promise<ICategoryReviewCandidate[]> {
    const query = new URLSearchParams();
    if (status) query.set('status', status);
    if (kind) query.set('kind', kind);
    const qs = query.toString();
    return this.get(`/admin/category-candidates${qs ? `?${qs}` : ''}`);
  }

  bulkApproveCategoryReviewCandidates(kind: CategoryReviewKindEnum): Promise<{ approved: number }> {
    return this.post('/admin/category-candidates/bulk-approve', { kind });
  }

  approveCategoryReviewCandidate(id: string): Promise<{ id: string; status: MergeCandidateStatusEnum }> {
    return this.post(`/admin/category-candidates/${id}/approve`);
  }

  rejectCategoryReviewCandidate(id: string): Promise<{ id: string; status: MergeCandidateStatusEnum }> {
    return this.post(`/admin/category-candidates/${id}/reject`);
  }

  sampleGoldForReview(mode: GoldReviewModeEnum, chain?: string, limit?: number): Promise<IReviewGoldProduct[]> {
    const query = new URLSearchParams({ mode });
    if (chain) query.set('chain', chain);
    if (limit) query.set('limit', String(limit));
    return this.get(`/admin/review/gold?${query.toString()}`);
  }

  sampleSilverForReview(mode: SilverReviewModeEnum, chain?: string, limit?: number): Promise<IReviewSilverProduct[]> {
    const query = new URLSearchParams({ mode });
    if (chain) query.set('chain', chain);
    if (limit) query.set('limit', String(limit));
    return this.get(`/admin/review/silver?${query.toString()}`);
  }

  setSilverCategory(silverProductId: string, categoryId: string): Promise<IReviewSilverProduct> {
    return this.post(`/admin/review/silver/${silverProductId}/category`, { categoryId });
  }

  getReviewCounts(): Promise<Record<string, number>> {
    return this.get('/admin/review/counts');
  }

  markReviewed(
    layer: QualityReviewLayerEnum,
    productId: string,
    verdict: QualityReviewVerdictEnum,
    note?: string,
  ): Promise<{ productId: string; verdict: QualityReviewVerdictEnum }> {
    return this.post(`/admin/review/${layer}/${productId}`, { verdict, note });
  }

  listIngestRuns(opts: { limit?: number; offset?: number; job?: string; activeOnly?: boolean } = {}): Promise<IIngestRun[]> {
    const query = new URLSearchParams(this.page(opts.limit, opts.offset));
    if (opts.job) query.set('job', opts.job);
    if (opts.activeOnly) query.set('activeOnly', 'true');
    return this.get(`/admin/runs/ingest?${query.toString()}`);
  }

  listSilverRuns(limit?: number, offset?: number): Promise<ISilverRun[]> {
    return this.get(`/admin/runs/silver?${this.page(limit, offset)}`);
  }

  listGoldRuns(limit?: number, offset?: number): Promise<IGoldRun[]> {
    return this.get(`/admin/runs/gold?${this.page(limit, offset)}`);
  }

  listSilverRunItems(runId: string, limit?: number, offset?: number): Promise<ISilverRunItem[]> {
    return this.get(`/admin/runs/silver/${runId}/items?${this.page(limit, offset)}`);
  }

  listGoldRunItems(runId: string, opts: { limit?: number; offset?: number; kind?: string } = {}): Promise<IGoldRunItem[]> {
    const query = new URLSearchParams(this.page(opts.limit, opts.offset));
    if (opts.kind) query.set('kind', opts.kind);
    return this.get(`/admin/runs/gold/${runId}/items?${query.toString()}`);
  }

  getReviewQueueCounts(): Promise<IReviewQueueCounts> {
    return this.get('/admin/to-review/counts');
  }

  listCategoryConflicts(limit?: number, offset?: number): Promise<ICategoryConflict[]> {
    return this.get(`/admin/to-review/categories?${this.page(limit, offset)}`);
  }

  resolveCategoryConflict(goldProductId: string, body: TResolveCategoryConflictInput): Promise<{ moved: number }> {
    return this.post(`/admin/to-review/categories/${goldProductId}`, body);
  }

  listEnglishNameReviews(limit?: number, offset?: number): Promise<IEnglishNameReview[]> {
    return this.get(`/admin/to-review/english-names?${this.page(limit, offset)}`);
  }

  resolveEnglishName(silverProductId: string, body: TResolveEnglishNameInput): Promise<{ id: string }> {
    return this.post(`/admin/to-review/english-names/${silverProductId}`, body);
  }

  listProductNameReviews(limit?: number, offset?: number): Promise<IProductNameReview[]> {
    return this.get(`/admin/to-review/names?${this.page(limit, offset)}`);
  }

  resolveProductName(silverProductId: string, body: TResolveProductNameInput): Promise<{ id: string }> {
    return this.post(`/admin/to-review/names/${silverProductId}`, body);
  }

  listSizeReviews(limit?: number, offset?: number): Promise<ISizeReview[]> {
    return this.get(`/admin/to-review/sizes?${this.page(limit, offset)}`);
  }

  resolveSizeReview(goldProductId: string, body: TResolveSizeReviewInput): Promise<{ members: number }> {
    return this.post(`/admin/to-review/sizes/${goldProductId}`, body);
  }

  listListingChecks(limit?: number, offset?: number): Promise<IListingCheck[]> {
    return this.get(`/admin/to-review/listings?${this.page(limit, offset)}`);
  }

  resolveListingCheck(
    silverProductId: string,
    body: TResolveListingCheckInput,
  ): Promise<{ id: string; goldProductId: string }> {
    return this.post(`/admin/to-review/listings/${silverProductId}`, body);
  }

  listHeldGold(limit?: number, offset?: number): Promise<IHeldGold[]> {
    return this.get(`/admin/to-review/held-gold?${this.page(limit, offset)}`);
  }

  listImageSuggestions(limit?: number, offset?: number): Promise<IGoldImageSuggestionGroup[]> {
    return this.get(`/admin/catalog/image-suggestions?${this.page(limit, offset)}`);
  }

  decideImageSuggestion(id: string, body: TDecideImageSuggestionInput): Promise<{ id: string; status: string }> {
    return this.post(`/admin/catalog/image-suggestions/${id}`, body);
  }

  createBrand(body: TCreateBrandInput): Promise<IBrand> {
    return this.post('/admin/catalog/brands', body);
  }

  listManufacturers(params: { search?: string; limit?: number; offset?: number } = {}): Promise<IManufacturer[]> {
    const search = new URLSearchParams();
    if (params.search) search.set('search', params.search);
    if (params.limit !== undefined) search.set('limit', String(params.limit));
    if (params.offset !== undefined) search.set('offset', String(params.offset));
    const qs = search.toString();
    return this.get(`/admin/catalog/manufacturers${qs ? `?${qs}` : ''}`);
  }

  createManufacturer(body: TCreateManufacturerInput): Promise<IManufacturer> {
    return this.post('/admin/catalog/manufacturers', body);
  }

  updateManufacturer(manufacturerId: string, body: TUpdateManufacturerInput): Promise<IManufacturer> {
    return this.patch(`/admin/catalog/manufacturers/${manufacturerId}`, body);
  }

  getManufacturerBrands(manufacturerId: string): Promise<IBrand[]> {
    return this.get(`/admin/catalog/manufacturers/${manufacturerId}/brands`);
  }

  listUnresolvedProducts(params: {
    kind: 'brand' | 'saleType';
    categoryId?: string;
    chainId?: string;
    search?: string;
    limit?: number;
    offset?: number;
  }): Promise<IUnresolvedProduct[]> {
    const query = new URLSearchParams();
    query.set('kind', params.kind);
    if (params.categoryId) query.set('categoryId', params.categoryId);
    if (params.chainId) query.set('chainId', params.chainId);
    if (params.search) query.set('search', params.search);
    if (params.limit != null) query.set('limit', String(params.limit));
    if (params.offset != null) query.set('offset', String(params.offset));
    return this.get(`/admin/catalog/products/unresolved?${query.toString()}`);
  }

  resolveBrand(productId: string, body: TResolveBrandInput): Promise<IUnresolvedProduct> {
    return this.post(`/admin/catalog/products/${productId}/resolve-brand`, body);
  }

  setSaleType(productId: string, body: TSetSaleTypeInput): Promise<IUnresolvedProduct> {
    return this.patch(`/admin/catalog/products/${productId}/sale-type`, body);
  }

  listChains(): Promise<IChain[]> {
    return this.get('/admin/chains');
  }

  updateChain(chainId: string, body: TUpdateChainInput): Promise<IChain> {
    return this.patch(`/admin/chains/${chainId}`, body);
  }

  // same multipart-bypass reasoning as uploadBrandAsset above.
  private async uploadChainAsset(chainId: string, file: File, path: 'logo' | 'image'): Promise<IChain> {
    const token = await this.options.getAuthToken?.();
    const form = new FormData();
    form.append('file', file);
    const res = await fetch(`${this.options.baseUrl}/admin/chains/${chainId}/${path}`, {
      method: 'POST',
      headers: token ? { Authorization: `Bearer ${token}` } : undefined,
      body: form,
    });
    if (!res.ok) {
      const body = await res.json().catch(() => undefined);
      throw new ApiError(res.status, body);
    }
    return res.json() as Promise<IChain>;
  }

  uploadChainLogo(chainId: string, file: File): Promise<IChain> {
    return this.uploadChainAsset(chainId, file, 'logo');
  }

  uploadChainImage(chainId: string, file: File): Promise<IChain> {
    return this.uploadChainAsset(chainId, file, 'image');
  }
}
