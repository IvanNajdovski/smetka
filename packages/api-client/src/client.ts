import type {
  IAppUser,
  IBrand,
  IBrandProduct,
  ICategoryReviewCandidate,
  ICategorySuggestion,
  ICategoryTreeNode,
  IMergeCandidateWithMembers,
  IProductAliasWithChain,
  IProductWithAliases,
  ISimilarProduct,
  MergeCandidateStatusEnum,
} from '@smetka/shared-types';
import type { TAttachAliasInput, TLoginInput, TRegisterInput, TUpdateBrandInput } from '@smetka/validation';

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

  register(input: TRegisterInput): Promise<IAppUser> {
    return this.post('/auth/register', input);
  }

  login(input: TLoginInput): Promise<{ accessToken: string }> {
    return this.post('/auth/login', input);
  }

  getMe(): Promise<IAppUser> {
    return this.get('/auth/me');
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

  getCategorySuggestions(categoryId: string): Promise<ICategorySuggestion[]> {
    return this.get(`/admin/catalog/categories/${categoryId}/suggestions`);
  }

  getSimilarProducts(productId: string): Promise<ISimilarProduct[]> {
    return this.get(`/admin/catalog/products/${productId}/similar`);
  }

  listCatalogProducts(params: {
    categoryId?: string;
    subcategoryIds?: string[];
    search?: string;
    sizeValue?: number;
    sizeUnit?: string;
    limit?: number;
    offset?: number;
  }): Promise<IProductWithAliases[]> {
    const query = new URLSearchParams();
    if (params.categoryId) query.set('categoryId', params.categoryId);
    if (params.subcategoryIds && params.subcategoryIds.length > 0) {
      query.set('subcategoryIds', params.subcategoryIds.join(','));
    }
    if (params.search) query.set('search', params.search);
    if (params.sizeValue != null) query.set('sizeValue', String(params.sizeValue));
    if (params.sizeUnit) query.set('sizeUnit', params.sizeUnit);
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

  removeProductAlias(productId: string, aliasId: string): Promise<IProductWithAliases> {
    return this.delete(`/admin/catalog/products/${productId}/aliases/${aliasId}`);
  }

  attachToProduct(productId: string, body: TAttachAliasInput): Promise<IProductWithAliases> {
    return this.post(`/admin/catalog/products/${productId}/aliases`, body);
  }

  mergeProducts(
    keeperProductId: string,
    memberProductIds: string[],
  ): Promise<{ id: string; status: MergeCandidateStatusEnum; keeperProductId: string }> {
    return this.post('/admin/catalog/products/merge', { keeperProductId, memberProductIds });
  }

  assignCategory(productId: string, categoryId: string): Promise<IProductWithAliases> {
    return this.patch(`/admin/catalog/products/${productId}/category`, { categoryId });
  }

  listBrands(params: {
    search?: string;
    checkRelatedProducts?: boolean;
    missingWebsite?: boolean;
    missingLogo?: boolean;
    missingImage?: boolean;
    limit?: number;
    offset?: number;
  }): Promise<IBrand[]> {
    const query = new URLSearchParams();
    if (params.search) query.set('search', params.search);
    if (params.checkRelatedProducts) query.set('checkRelatedProducts', 'true');
    if (params.missingWebsite) query.set('missingWebsite', 'true');
    if (params.missingLogo) query.set('missingLogo', 'true');
    if (params.missingImage) query.set('missingImage', 'true');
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
  }): Promise<{ count: number }> {
    const query = new URLSearchParams();
    if (params.search) query.set('search', params.search);
    if (params.checkRelatedProducts) query.set('checkRelatedProducts', 'true');
    if (params.missingWebsite) query.set('missingWebsite', 'true');
    if (params.missingLogo) query.set('missingLogo', 'true');
    if (params.missingImage) query.set('missingImage', 'true');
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

  listCategoryReviewCandidates(status?: MergeCandidateStatusEnum): Promise<ICategoryReviewCandidate[]> {
    const query = status ? `?status=${status}` : '';
    return this.get(`/admin/category-candidates${query}`);
  }

  approveCategoryReviewCandidate(id: string): Promise<{ id: string; status: MergeCandidateStatusEnum }> {
    return this.post(`/admin/category-candidates/${id}/approve`);
  }

  rejectCategoryReviewCandidate(id: string): Promise<{ id: string; status: MergeCandidateStatusEnum }> {
    return this.post(`/admin/category-candidates/${id}/reject`);
  }
}
