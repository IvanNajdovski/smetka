import type {
  IPage,
  ICollectionList,
  ICollectionPage,
  IAdminCollection,
  IAdminCollectionProduct,
  IReportPage,
  ReportStatusEnum,
  IBrandPage,
  ICompanyDirectory,
  ICompanyPage,
  IChainPage,
  ISitemapEntries,
  IProductPage,
  IProductRedirect,
  IProductPriceCheckResult,
  IProductPriceChecks,
  IProductPriceHistory,
  IProductStoreAvailability,
  IAppUser,
  IAuthTokens,
  IAdminUser,
  IAccountExport,
  AdminUserFilterEnum,
  ITrafficBlock,
  ITrafficRoute,
  ITrafficVisitor,
  TrafficFilterEnum,
  IBrand,
  IBrandProduct,
  IChain,
  IChainIngestRequest,
  IChainIngestStop,
  ICategoryReviewCandidate,
  ICategoryTreeNode,
  IGoldCategorySuggestion,
  IGoldProductPage,
  IGoldProductWithMembers,
  IManufacturer,
  IGoldAuditFinding,
  IMergeCandidateWithMembers,
  IProductAliasWithChain,
  IReceipt,
  IShopPlanResult,
  ISavedShoppingList,
  ISharedShoppingList,
  ICostOverTime,
  IInflationByChain,
  IShopRouteResult,
  IShopTown,
  IUserSettings,
  IReceiptPage,
  ISavedReceipt,
  IReceiptLineSuggestion,
  IReceiptLineWithProduct,
  IReceiptWithLines,
  ISpendingBreakdown,
  ISpendingItems,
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
  IStoreHoursReviewItem,
  IChainStoreAdmin,
  IGoldImageCheck,
  IGoldImageCheckDecision,
  IGoldImageSuggestionGroup,
  IImageSuggestionDecision,
  IBrandImageSuggestionGroup,
  IBrandImageSuggestionDecision,
  IListingCheckGroup,
  ILandingDeals,
  ILandingDealsPage,
  ILandingHero,
  ILandingHeroChains,
  IChainDirectory,
  ILandingProductRows,
  ILandingBrandDirectory,
  ILandingBrandRows,
  ILandingBrandsPage,
  ILandingProductsPage,
  IProductSimilarOptions,
  CategoryReviewKindEnum,
  GoldReviewModeEnum,
  MergeCandidateStatusEnum,
  QualityReviewLayerEnum,
  QualityReviewVerdictEnum,
  SilverReviewModeEnum,
  IGoldRun,
  IGoldRunItem,
  IIngestChainStore,
  IRunsDay,
  IIngestRun,
  TPipelineRunEntry,
  ISilverRun,
  ISilverRunItem,
  IAdminGoldDetail,
  IAdminGoldRow,
  IAdminLinkCheck,
  IAdminPage,
  IAdminSilverDetail,
  IAdminSilverRow,
  IWebNotificationPage,
  INotificationPreferences,
  IProductAlertRules,
  IAlertStore,
  IWeeklySavings,
  IPushRegistered,
} from '@smetka/shared-types';
import type {
  TAttachAliasInput,
  TCreateBrandInput,
  TCreateManufacturerInput,
  TListReceiptsQueryInput,
  TLoginInput,
  TRefreshTokenInput,
  TForgotPasswordInput,
  TResetPasswordInput,
  TVerifyEmailInput,
  TResendVerificationInput,
  TChangePasswordInput,
  TChangeEmailInput,
  TDeleteAccountInput,
  TUpdateAdminUserInput,
  TCreateTrafficBlockInput,
  TTrafficRoutesQuery,
  TTrafficVisitorsQuery,
  TAdminCollectionProductsQuery,
  TRegisterInput,
  TAdminGoldListQuery,
  TAuditFindingsQueryInput,
  TResolveAuditFindingInput,
  TResolveBrandInput,
  TResolveCategoryConflictInput,
  TResolveEnglishNameInput,
  TResolveProductNameInput,
  TResolveSizeReviewInput,
  TSetStoreHoursInput,
  TUpdateStoreMallInput,
  TUpdateStoreStatusInput,
  TUpdateStoreLocationInput,
  TDecideImageCheckInput,
  TDecideImageSuggestionInput,
  TDecideBrandImageSuggestionInput,
  TMissingImagesQueryInput,
  TReviewQueueQueryInput,
  TResolveListingCheckInput,
  TSetSaleTypeInput,
  TAddGoldImageInput,
  TFlagGoldImageInput,
  TOrderGoldImagesInput,
  TUpdateBrandInput,
  TAddBrandDistributorInput,
  TUpdateChainInput,
  TUpdateManufacturerInput,
  TMatchReceiptLineInput,
  TShopPlanInput,
  TUserSettingsPatch,
  TOrganizeListsInput,
  TCreateShoppingListInput,
  TUpdateShoppingListInput,
  TShopRouteInput,
  TUploadReceiptInput,
  TLandingBrandDirectoryQuery,
  TLandingProductRowsQuery,
  TLandingBrandsQuery,
  TLandingProductsQuery,
  TLandingSimilarQuery,
  TLandingDealsQuery,
  TLandingCompanyDealsQuery,
  TLandingCompanyDirectoryQuery,
  TAdminListQuery,
  TAdminSilverListQuery,
  TUpdateAdminGoldInput,
  TCreateGoldPackItemInput,
  TUpdateGoldPackItemInput,
  TUpdateAdminSilverInput,
  TPipelineRunsQueryInput,
  TAllRunsQueryInput,
  TCreateBrandReportInput,
  TCreateChainRequestInput,
  TCreateProductReportInput,
  TListReportsQueryInput,
  TPushTokenInput,
  TRemovePushTokenInput,
  TRenewPushTokenInput,
  TWithdrawPushInput,
  TNotificationPageQuery,
  TMarkNotificationsReadInput,
  TNotificationPreferencesInput,
  TBrowserSubscriptionInput,
  TProductAlertRuleInput,
} from '@smetka/validation';

type TMaybePromise<T> = T | Promise<T>;

/** where an app keeps its tokens (localStorage, the phone's keystore) */
export interface IAuthTokenStore {
  getAccessToken: () => TMaybePromise<string | undefined>;
  getRefreshToken: () => TMaybePromise<string | undefined>;
  setTokens: (tokens: IAuthTokens) => TMaybePromise<void>;
  /** the session is over (refresh refused): forget both tokens and show signed out */
  clear: () => TMaybePromise<void>;
}

export interface IApiClientOptions {
  baseUrl: string;
  /** Called on every request; return undefined for no auth header. Ignored when tokenStore is set. */
  getAuthToken?: () => string | undefined | Promise<string | undefined>;
  /** with a store, a 401 on a signed-in request trades the refresh token for
   *  a new pair once (shared by requests that fail together) and retries */
  tokenStore?: IAuthTokenStore;
  /** gives up (AbortError) on a read not answered in this time; left out: never */
  readTimeoutMs?: number;
  /** what the mobile app calls itself (a browser sends its own) */
  userAgent?: string;
}

/** routes whose 401 means wrong credentials, not an expired access token */
const NO_REFRESH_PATHS = ['/auth/login', '/auth/refresh', '/auth/logout', '/auth/register'];

/** the account in an access token (a JWT's `sub`); undefined when unreadable */
const accountOf = (token: string): unknown => {
  try {
    const payload = token.split('.')[1].replace(/-/g, '+').replace(/_/g, '/');
    return (JSON.parse(atob(payload.padEnd(Math.ceil(payload.length / 4) * 4, '='))) as { sub?: unknown }).sub;
  } catch {
    return undefined;
  }
};

export class ApiError extends Error {
  constructor(
    public readonly status: number,
    public readonly body: unknown,
  ) {
    super(`API request failed with status ${status}`);
  }
}

export class ApiClient {
  /** the refresh in flight, so requests failing together refresh once */
  private refreshing: Promise<string | undefined> | undefined;

  constructor(private readonly options: IApiClientOptions) {}

  private accessToken(): Promise<string | undefined> {
    const { tokenStore, getAuthToken } = this.options;
    return Promise.resolve(tokenStore ? tokenStore.getAccessToken() : getAuthToken?.());
  }

  /** one request, and on a 401 with an access token sent: a refresh and one retry */
  private async send(
    path: string,
    build: (token: string | undefined) => RequestInit,
    isRead = false,
  ): Promise<Response> {
    const token = await this.accessToken();
    const res = await this.fetchOnce(path, build(token), isRead);
    if (res.status !== 401 || !token || !this.options.tokenStore || NO_REFRESH_PATHS.includes(path)) return res;
    const fresh = await this.refreshTokens(token);
    // another account signed in meanwhile: never repeat this one's request as theirs
    return fresh && accountOf(fresh) === accountOf(token) ? this.fetchOnce(path, build(fresh), isRead) : res;
  }

  private named(init: RequestInit): RequestInit {
    const { userAgent } = this.options;
    return userAgent ? { ...init, headers: { ...(init.headers as Record<string, string> | undefined), 'User-Agent': userAgent } } : init;
  }

  /** only a read is given up on: repeating it changes nothing */
  private async fetchOnce(path: string, request: RequestInit, isRead: boolean): Promise<Response> {
    const init = this.named(request);
    const { baseUrl, readTimeoutMs } = this.options;
    if (!readTimeoutMs || !isRead) return fetch(`${baseUrl}${path}`, init);
    const giveUp = new AbortController();
    const timer = setTimeout(() => giveUp.abort(), readTimeoutMs);
    try {
      return await fetch(`${baseUrl}${path}`, { ...init, signal: giveUp.signal });
    } finally {
      clearTimeout(timer);
    }
  }

  /** a new access token from the stored refresh token, or undefined when the session is over */
  private refreshTokens(rejected: string): Promise<string | undefined> {
    this.refreshing ??= this.doRefresh(rejected).finally(() => {
      this.refreshing = undefined;
    });
    return this.refreshing;
  }

  private async doRefresh(rejected: string): Promise<string | undefined> {
    const store = this.options.tokenStore;
    if (!store) return undefined;
    // another tab or request may have refreshed already
    const current = await store.getAccessToken();
    if (current && current !== rejected) return current;
    const refreshToken = await store.getRefreshToken();
    if (!refreshToken) {
      await store.clear();
      return undefined;
    }
    let res: Response;
    try {
      res = await fetch(`${this.options.baseUrl}/auth/refresh`, this.named({
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ refreshToken }),
      }));
    } catch {
      return undefined; // offline: keep the session, the request fails as it would anyway
    }
    if (res.ok) {
      const tokens = (await res.json()) as IAuthTokens;
      // signed out, or someone else in, while it was asked: theirs stays
      if ((await store.getRefreshToken()) !== refreshToken) return undefined;
      await store.setTokens(tokens);
      return tokens.accessToken;
    }
    if (res.status === 401) {
      // a tab that refreshed at the same moment won the swap and stored the new pair
      if ((await store.getRefreshToken()) !== refreshToken) return (await store.getAccessToken()) ?? undefined;
      await store.clear();
    }
    return undefined;
  }

  private async request<T>(path: string, init?: RequestInit, isRead = init?.method === 'GET'): Promise<T> {
    const build = (token: string | undefined) => ({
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
    const res = await this.send(path, build, isRead);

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

  // always a JSON body, "{}" when there's nothing to send: on smetka.mk a
  // bodyless POST reaches the API with a content type Fastify has no parser
  // for and gets 415 Unsupported Media Type (following a product after a
  // receipt's Save, 2026-12-03); a direct call to the API doesn't
  post<T>(path: string, body?: unknown): Promise<T> {
    return this.request<T>(path, {
      method: 'POST',
      body: JSON.stringify(body ?? {}),
    });
  }

  /** a POST that only asks (its question is too long for a URL): given up on like a GET */
  private ask<T>(path: string, body: unknown): Promise<T> {
    return this.request<T>(path, { method: 'POST', body: JSON.stringify(body) }, true);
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

  /** the signed-in phone's Expo push token and notification language; replaces an earlier one */
  setPushToken(input: TPushTokenInput): Promise<IPushRegistered> {
    return this.post('/push/token', input);
  }

  /** at launch: updates this phone's registration if it's still there, never makes one */
  renewPushToken(input: TRenewPushTokenInput): Promise<IPushRegistered> {
    return this.post('/push/token/renew', input);
  }

  /** an attempt to register that was turned off can't register any more */
  withdrawPush(input: TWithdrawPushInput): Promise<void> {
    return this.post('/push/token/withdraw', input);
  }

  /** no more push notifications for this account on this phone; works signed out,
   *  and leaves another account's or phone's registration alone */
  removePushToken(input: TRemovePushTokenInput): Promise<void> {
    return this.post('/push/token/remove', input);
  }

  health(): Promise<{ status: string }> {
    return this.get('/health');
  }

  /** public, no auth: the web home page's chain carousel */
  getLandingHero(): Promise<ILandingHero> {
    return this.get('/landing/hero');
  }

  /** public: the hero's chains, flyers and all-brands ribbon, fast (the highlights come from getLandingHero) */
  getLandingHeroChains(): Promise<ILandingHeroChains> {
    return this.get('/landing/hero/chains');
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
  /** public: the home brand section, a page of brands (optionally one department's) */
  getLandingBrands(query: Partial<TLandingBrandsQuery> = {}): Promise<ILandingBrandsPage> {
    const params = new URLSearchParams();
    for (const [key, value] of Object.entries(query)) {
      if (value !== undefined) params.set(key, String(value));
    }
    const qs = params.toString();
    return this.get(`/landing/brands${qs ? `?${qs}` : ''}`);
  }
  /** public: the /brands page, every brand with a released product, most products first */
  /** public: the /products page's rows, every department or one's subcategories */
  getLandingProductRows(query: Partial<TLandingProductRowsQuery> = {}): Promise<ILandingProductRows> {
    return this.get(`/landing/products/rows${toQuery(query)}`);
  }

  /** public: the seasonal collections, the ones in season first */
  getCollections(): Promise<ICollectionList> {
    return this.get('/landing/collections');
  }

  /** public: one collection's header and department chips (products: getLandingProducts({ collection })) */
  getCollectionPage(slug: string): Promise<ICollectionPage> {
    return this.get(`/landing/collections/${slug}`);
  }

  /** public: the /chains page, every chain with its stores */
  getChainDirectory(): Promise<IChainDirectory> {
    return this.get('/landing/chains');
  }

  /** public: the /brands page's "By category", every department as a row of brands */
  getLandingBrandRows(): Promise<ILandingBrandRows> {
    return this.get('/landing/brands/rows');
  }

  getLandingBrandDirectory(query: Partial<TLandingBrandDirectoryQuery> = {}): Promise<ILandingBrandDirectory> {
    const params = new URLSearchParams();
    for (const [key, value] of Object.entries(query)) {
      if (value !== undefined) params.set(key, String(value));
    }
    const qs = params.toString();
    return this.get(`/landing/brands/directory${qs ? `?${qs}` : ''}`);
  }


  getBrandPage(id: string): Promise<IBrandPage> {
    return this.get(`/landing/brands/${encodeURIComponent(id)}`);
  }

  /** public: the companies directory, a page at a time, optionally a name search */
  getCompanyDirectory(query: Partial<TLandingCompanyDirectoryQuery> = {}): Promise<ICompanyDirectory> {
    const params = new URLSearchParams();
    for (const [key, value] of Object.entries(query)) {
      if (value !== undefined) params.set(key, String(value));
    }
    const qs = params.toString();
    return this.get(`/landing/companies${qs ? `?${qs}` : ''}`);
  }

  /** public: a company's page (header, brands, department chips) */
  getCompanyPage(id: string): Promise<ICompanyPage> {
    return this.get(`/landing/companies/${encodeURIComponent(id)}`);
  }

  /** public: one page of a company's deals today (its brands' products) */
  getCompanyDeals(id: string, query: Partial<TLandingCompanyDealsQuery> = {}): Promise<ILandingDealsPage> {
    const params = new URLSearchParams();
    for (const [key, value] of Object.entries(query)) {
      if (value !== undefined) params.set(key, String(value));
    }
    const qs = params.toString();
    return this.get(`/landing/companies/${encodeURIComponent(id)}/deals${qs ? `?${qs}` : ''}`);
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

  /** public: the product a merged-away product's page now lives at (404 when none) */
  getProductRedirect(id: string): Promise<IProductRedirect> {
    return this.get(`/landing/products/${encodeURIComponent(id)}/redirect`);
  }

  /** public: the product page's "Similar by" row, one option, one page */
  getLandingSimilarProducts(id: string, query: Partial<TLandingSimilarQuery> = {}): Promise<ILandingProductsPage> {
    const params = new URLSearchParams();
    for (const [key, value] of Object.entries(query)) {
      if (value !== undefined) params.set(key, String(value));
    }
    const qs = params.toString();
    return this.get(`/landing/products/${encodeURIComponent(id)}/similar${qs ? `?${qs}` : ''}`);
  }

  /** public: how many products each "Similar by" option finds (0 = no chip) */
  getLandingSimilarOptions(id: string): Promise<IProductSimilarOptions> {
    return this.get(`/landing/products/${encodeURIComponent(id)}/similar/options`);
  }

  /** public: today's lowest price against the product's last 30 days */
  getProductPriceCheck(id: string): Promise<IProductPriceCheckResult> {
    return this.get(`/landing/products/${encodeURIComponent(id)}/price-check`);
  }

  /** public: each chain's price over time (the product page's graph) */
  getProductPriceHistory(id: string): Promise<IProductPriceHistory> {
    return this.get(`/landing/products/${encodeURIComponent(id)}/price-history`);
  }

  /** public: price checks for up to PRICE_CHECKS_MAX_IDS products */
  getProductPriceChecks(ids: string[]): Promise<IProductPriceChecks> {
    return this.get(`/landing/products/price-checks?ids=${ids.join(',')}`);
  }

  /** public: every store listing a product today, per chain (the product page's store availability) */
  getProductStores(id: string): Promise<IProductStoreAvailability> {
    return this.get(`/landing/products/${encodeURIComponent(id)}/stores`);
  }

  /** the user's followed products, priced like the compare list, one page */
  /** "Report a problem" on a product page (public, no account) */
  reportProduct(input: TCreateProductReportInput): Promise<{ id: string }> {
    return this.post('/reports/products', input);
  }

  /** "Store missing? Request it": from a shopper or the owner (public, no account) */
  requestChain(input: TCreateChainRequestInput): Promise<{ id: string }> {
    return this.post('/reports/chains', input);
  }

  /** "Report a problem" on a brand page (public, no account) */
  reportBrand(input: TCreateBrandReportInput): Promise<{ id: string }> {
    return this.post('/reports/brands', input);
  }

  /** the admin's Reports page, newest first */
  listReports(query: TListReportsQueryInput = {}): Promise<IReportPage> {
    const params = new URLSearchParams();
    for (const [key, value] of Object.entries(query)) {
      if (value !== undefined && value !== '') params.set(key, String(value));
    }
    return this.get(`/admin/reports?${params.toString()}`);
  }

  setReportStatus(id: string, status: ReportStatusEnum): Promise<{ id: string; status: ReportStatusEnum }> {
    return this.patch(`/admin/reports/${id}`, { status });
  }

  /** authenticated: "My products" by category, every department of the
   *  followed products or one department's subcategories */
  getWatchlistProductRows(query: Partial<TLandingProductRowsQuery> = {}): Promise<ILandingProductRows> {
    return this.get(`/watchlist/products/rows${toQuery(query)}`);
  }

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

  listProducts(ids: string[]): Promise<{ original: string; id: string; name: string; nameEn: string | null; imageUrl: string | null }[]> {
    return this.post('/shop/list-products', ids);
  }

  /** the shopping list (products and quantities) split over 1, 2 and 3 nearby stores (or a town's); public */
  shopPlan(input: TShopPlanInput): Promise<IShopPlanResult> {
    return this.ask('/shop/plan', input);
  }

  /** a car route through a plan's stops in the quickest order (empty when routing is off) */
  shopRoute(input: TShopRouteInput): Promise<IShopRouteResult> {
    return this.ask('/shop/route', input);
  }

  getUserSettings(): Promise<IUserSettings> {
    return this.get('/user-settings');
  }

  updateUserSettings(input: TUserSettingsPatch): Promise<IUserSettings> {
    return this.patch('/user-settings', input);
  }

  /** towns with stores, most stores first: the list's "where to buy" without a location */
  shopTowns(): Promise<IShopTown[]> {
    return this.get('/shop/towns');
  }

  /** the signed-in user's saved shopping lists, last changed first */
  getShoppingLists(): Promise<ISavedShoppingList[]> {
    return this.get('/shopping-lists');
  }

  /** a new saved list: given lines, or the user's favourites (fromFavourites) */
  organizeLists(input: TOrganizeListsInput): Promise<ISavedShoppingList[]> {
    return this.post('/shopping-lists/organize', input);
  }

  createShoppingList(input: TCreateShoppingListInput): Promise<ISavedShoppingList> {
    return this.post('/shopping-lists', input);
  }

  /** renames a saved list and/or writes all its lines */
  updateShoppingList(id: string, input: TUpdateShoppingListInput): Promise<ISavedShoppingList> {
    return this.patch(`/shopping-lists/${id}`, input);
  }

  deleteShoppingList(id: string): Promise<{ id: string }> {
    return this.delete(`/shopping-lists/${id}`);
  }

  /** turns a saved list's read-only share link on (the list comes back with its shareToken) or off */
  shareShoppingList(id: string, isShared: boolean): Promise<ISavedShoppingList> {
    return isShared ? this.post(`/shopping-lists/${id}/share`) : this.delete(`/shopping-lists/${id}/share`);
  }

  /** a list opened from its share link (no account needed) */
  getSharedShoppingList(token: string): Promise<ISharedShoppingList> {
    return this.get(`/shopping-lists/shared/${encodeURIComponent(token)}`);
  }

  /** the signed-in user's inbox, 30 at a time, newest first */
  getNotifications(query: TNotificationPageQuery = {}): Promise<IWebNotificationPage> {
    const params = new URLSearchParams(Object.entries(query).filter(([, v]) => v != null) as [string, string][]);
    return this.get(`/notifications${params.size ? `?${params.toString()}` : ''}`);
  }

  getMissedNotifications(after: string): Promise<IWebNotificationPage> {
    return this.get(`/notifications/missed?after=${encodeURIComponent(after)}`);
  }

  // Native EventSource cannot attach the access token or refresh it on 401.
  openNotificationStream(signal: AbortSignal): Promise<Response> {
    return this.send('/notifications/stream', (token) => ({
      signal,
      headers: { Accept: 'text/event-stream', ...(token ? { Authorization: `Bearer ${token}` } : {}) },
    }));
  }

  markNotificationsRead(input: TMarkNotificationsReadInput): Promise<{ ok: true }> {
    return this.patch('/notifications/read', input);
  }

  getNotificationPreferences(): Promise<INotificationPreferences> {
    return this.get('/notifications/preferences');
  }

  updateNotificationPreferences(input: TNotificationPreferencesInput): Promise<{ ok: true }> {
    return this.patch('/notifications/preferences', input);
  }

  /** saves this browser's push subscription for the user */
  subscribeBrowserPush(input: TBrowserSubscriptionInput): Promise<{ ok: true }> {
    return this.post('/notifications/subscribe', input);
  }

  /** whether this browser's subscription is saved for the user */
  getBrowserPushStatus(endpoint: string): Promise<{ enabled: boolean }> {
    return this.post('/notifications/status', { endpoint });
  }

  unsubscribeBrowserPush(endpoint: string): Promise<{ ok: true }> {
    return this.post('/notifications/unsubscribe', { endpoint });
  }

  /** the user's product alert rules and the chains to choose from */
  getProductAlertRules(): Promise<IProductAlertRules> {
    return this.get('/savings/rules');
  }

  /** a chain's open stores, for a product alert */
  getAlertStores(chainId: string): Promise<IAlertStore[]> {
    return this.get(`/savings/stores/${chainId}`);
  }

  updateProductAlertRule(goldProductId: string, input: TProductAlertRuleInput): Promise<{ ok: true }> {
    return this.patch(`/savings/rules/${goldProductId}`, input);
  }

  /** a saved list priced on the latest price day and a week before */
  getWeeklySavings(listId: string): Promise<IWeeklySavings> {
    return this.get(`/savings/lists/${listId}`);
  }

  setWeeklySavings(listId: string, weekly: boolean): Promise<{ weekly: boolean }> {
    return this.patch(`/savings/lists/${listId}`, { weekly });
  }

  /** adds a gold product to the user's watchlist (a heart on a product card) */
  followProduct(goldProductId: string, notify?: boolean): Promise<{ goldProductId: string; muted: boolean }> {
    return this.post(`/watchlist/${goldProductId}`, { notify });
  }

  /** followed products whose notifications are off */
  getWatchlistQuietIds(): Promise<string[]> {
    return this.get('/watchlist/quiet');
  }

  /** the bell on a followed product */
  setWatchlistNotify(goldProductId: string, notify: boolean): Promise<{ goldProductId: string; notify: boolean }> {
    return this.patch(`/watchlist/${goldProductId}/notify`, { notify });
  }

  /** takes it off the watchlist (purchase history is kept) */
  unfollowProduct(goldProductId: string): Promise<unknown> {
    return this.delete(`/watchlist/${goldProductId}`);
  }

  register(input: TRegisterInput): Promise<IAppUser> {
    return this.post('/auth/register', input);
  }

  login(input: TLoginInput): Promise<IAuthTokens> {
    return this.post('/auth/login', input);
  }

  /** a new pair for the device's refresh token (the client does this itself on a 401) */
  refreshSession(input: TRefreshTokenInput): Promise<IAuthTokens> {
    return this.post('/auth/refresh', input);
  }

  /** sign out on this device: ends its session on the server */
  logout(input: TRefreshTokenInput): Promise<{ ok: true }> {
    return this.post('/auth/logout', input);
  }

  getMe(): Promise<IAppUser> {
    return this.get('/auth/me');
  }

  /** emails a reset link if the address has an account; answers the same either way */
  forgotPassword(input: TForgotPasswordInput): Promise<{ ok: true }> {
    return this.post('/auth/forgot-password', input);
  }

  /** the emailed token and a new password; signs out every device */
  resetPassword(input: TResetPasswordInput): Promise<{ ok: true }> {
    return this.post('/auth/reset-password', input);
  }

  verifyEmail(input: TVerifyEmailInput): Promise<{ ok: true }> {
    return this.post('/auth/verify-email', input);
  }

  /** authenticated: the confirm-your-email message again */
  resendVerification(input: TResendVerificationInput): Promise<{ ok: true }> {
    return this.post('/auth/resend-verification', input);
  }

  /** authenticated: a new password; every device is signed out, this one gets a new session */
  changePassword(input: TChangePasswordInput): Promise<IAuthTokens> {
    return this.post('/auth/change-password', input);
  }

  /** authenticated: sends a confirm link to the new address; the account moves once it's opened */
  changeEmail(input: TChangeEmailInput): Promise<{ ok: true }> {
    return this.post('/auth/change-email', input);
  }

  /** authenticated: deletes the account and everything it holds */
  deleteAccount(input: TDeleteAccountInput): Promise<void> {
    return this.post('/auth/delete-account', input);
  }

  /** authenticated: everything stored for the account ("Download my data") */
  exportAccount(): Promise<IAccountExport> {
    return this.get('/auth/export');
  }

  /** Raw QR bytes (base64) + OCR lines; the server parses both. Check `parseStatus` on the result — only `ok` is a usable receipt. */
  uploadReceipt(input: TUploadReceiptInput): Promise<IReceipt> {
    return this.post('/receipts', input);
  }

  listReceipts(params: TListReceiptsQueryInput = {}): Promise<IReceiptPage> {
    const query = new URLSearchParams();
    if (params.limit != null) query.set('limit', String(params.limit));
    if (params.offset != null) query.set('offset', String(params.offset));
    if (params.q) query.set('q', params.q);
    if (params.chainId) query.set('chainId', params.chainId);
    if (params.month) query.set('month', params.month);
    const qs = query.toString();
    return this.get(`/receipts${qs ? `?${qs}` : ''}`);
  }

  getReceipt(receiptId: string): Promise<IReceiptWithLines> {
    return this.get(`/receipts/${encodeURIComponent(receiptId)}`);
  }

  /** Listings an unmatched line could be (the register cut its name short), closest price first; with `q`, the store's products matching that search. */
  getReceiptLineSuggestions(receiptId: string, lineId: string, q?: string): Promise<IReceiptLineSuggestion[]> {
    const search = q?.trim() ? `?${new URLSearchParams({ q: q.trim() }).toString()}` : '';
    return this.get(
      `/receipts/${encodeURIComponent(receiptId)}/lines/${encodeURIComponent(lineId)}/suggestions${search}`,
    );
  }

  /** Removes one of the caller's receipts (a wrong scan); its products' stats are rebuilt. */
  deleteReceipt(receiptId: string): Promise<void> {
    return this.delete(`/receipts/${encodeURIComponent(receiptId)}`);
  }

  /** Throws away a scan left without Save. Never deletes a saved receipt, even while its Save is on the way. */
  discardReceiptDraft(receiptId: string): Promise<void> {
    return this.delete(`/receipts/${encodeURIComponent(receiptId)}/draft`);
  }

  /** A draft's line matched automatically (the upload's matching, one line at a time, so a client can show progress). */
  resolveReceiptLine(receiptId: string, lineId: string): Promise<IReceiptLineWithProduct> {
    return this.post(
      `/receipts/${encodeURIComponent(receiptId)}/lines/${encodeURIComponent(lineId)}/resolve`,
      {},
    );
  }

  /** Stores a draft: listed, and counted in spending and stats when its lines add up. */
  saveReceipt(receiptId: string, notFollowed: string[] = []): Promise<ISavedReceipt> {
    return this.post(`/receipts/${encodeURIComponent(receiptId)}/save`, { notFollowed });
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

  /** all receipts' (or one receipt's) products priced week by week */
  getCostOverTime(query: { receiptId?: string; weeks?: number } = {}): Promise<ICostOverTime> {
    const params = new URLSearchParams();
    if (query.receiptId) params.set('receiptId', query.receiptId);
    if (query.weeks) params.set('weeks', String(query.weeks));
    const qs = params.toString();
    return this.get(`/receipts/cost-over-time${qs ? `?${qs}` : ''}`);
  }

  /** the user's products at each chain now against 3, 6 and 12 months ago */
  getInflationByChain(): Promise<IInflationByChain> {
    return this.get('/receipts/inflation-by-chain');
  }

  getSpendingSummary(): Promise<ISpendingSummary> {
    return this.get('/receipts/spending');
  }

  /** one month ("2026-12") split by chain and by category */
  getSpendingBreakdown(month: string, days?: number): Promise<ISpendingBreakdown> {
    return this.get(`/receipts/spending/breakdown?month=${encodeURIComponent(month)}${days ? `&days=${days}` : ''}`);
  }

  /** the products behind one category that month; without one, the lines still to sort */
  getSpendingItems(query: { month: string; categoryId?: string }): Promise<ISpendingItems> {
    const params = new URLSearchParams({ month: query.month });
    if (query.categoryId) params.set('categoryId', query.categoryId);
    return this.get(`/receipts/spending/items?${params}`);
  }

  listMergeCandidates(status?: MergeCandidateStatusEnum): Promise<IMergeCandidateWithMembers[]> {
    const query = status ? `?status=${status}` : '';
    return this.get(`/admin/merge-candidates${query}`);
  }

  /** To review -> Duplicates, surest first */
  listPendingMergeCandidates(limit?: number, offset?: number, search?: string, chain?: string): Promise<IPage<IMergeCandidateWithMembers>> {
    const extra = new URLSearchParams();
    if (search) extra.set('search', search);
    if (chain) extra.set('chain', chain);
    const rest = extra.toString();
    return this.get(`/admin/merge-candidates/pending?${this.page(limit, offset)}${rest ? `&${rest}` : ''}`);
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

  /** To review -> Audit, and a gold product's own warnings (`product`) */
  listAuditFindings(query: TAuditFindingsQueryInput): Promise<IAdminPage<IGoldAuditFinding>> {
    return this.get(`/admin/audit-findings${toQuery(query)}`);
  }

  resolveAuditFinding(id: string, body: TResolveAuditFindingInput): Promise<{ id: string; status: string }> {
    return this.post(`/admin/audit-findings/${id}/resolve`, body);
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
  // sourceUrl: the page the file came from; shows: what the photo shows (the
  // product page's alt text, counted as reviewed). Both are sent before the
  // file, since the API reads the fields that arrive ahead of it
  async uploadGoldImage(productId: string, file: File, sourceUrl?: string, shows?: string): Promise<IGoldProductWithMembers> {
    const form = new FormData();
    if (sourceUrl) form.append('sourceUrl', sourceUrl);
    if (shows) form.append('shows', shows);
    form.append('file', file);
    const res = await this.send(`/admin/catalog/products/${productId}/images`, (token) => ({
      method: 'POST',
      headers: token ? { Authorization: `Bearer ${token}` } : undefined,
      body: form,
    }));
    if (!res.ok) {
      const body = await res.json().catch(() => undefined);
      throw new ApiError(res.status, body);
    }
    return res.json() as Promise<IGoldProductWithMembers>;
  }

  // To review > Copyright: the new file takes the staged image's place
  async replaceGoldImage(productId: string, imageId: string, file: File, sourceUrl?: string): Promise<IGoldProductWithMembers> {
    const form = new FormData();
    if (sourceUrl) form.append('sourceUrl', sourceUrl);
    form.append('file', file);
    const res = await this.send(`/admin/catalog/products/${productId}/images/${imageId}/replace`, (token) => ({
      method: 'POST',
      headers: token ? { Authorization: `Bearer ${token}` } : undefined,
      body: form,
    }));
    if (!res.ok) {
      const body = await res.json().catch(() => undefined);
      throw new ApiError(res.status, body);
    }
    return res.json() as Promise<IGoldProductWithMembers>;
  }

  flagGoldImage(productId: string, imageId: string, body: TFlagGoldImageInput): Promise<IGoldProductWithMembers> {
    return this.patch(`/admin/catalog/products/${productId}/images/${imageId}/flag`, body);
  }

  listCopyrightImages(limit = 20, offset = 0): Promise<IPage<IGoldImageSuggestionGroup>> {
    return this.get(`/admin/catalog/image-flags?limit=${limit}&offset=${offset}`);
  }

  listImageChecks(limit = 20, offset = 0): Promise<IPage<IGoldImageCheck>> {
    return this.get(`/admin/catalog/image-checks?limit=${limit}&offset=${offset}`);
  }

  decideImageCheck(id: string, body: TDecideImageCheckInput): Promise<IGoldImageCheckDecision> {
    return this.post(`/admin/catalog/image-checks/${id}`, body);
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

  /** records who distributes the brand in a country; returns the brand */
  addBrandDistributor(brandId: string, body: TAddBrandDistributorInput): Promise<IBrand> {
    return this.post(`/admin/catalog/brands/${brandId}/distributors`, body);
  }

  removeBrandDistributor(brandId: string, distributorId: string): Promise<IBrand> {
    return this.delete(`/admin/catalog/brands/${brandId}/distributors/${distributorId}`);
  }

  getBrandProducts(brandId: string, limit?: number, offset?: number): Promise<IPage<IBrandProduct>> {
    return this.get(`/admin/catalog/brands/${brandId}/products?${this.page(limit, offset)}`);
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

  private queueQuery(query: TReviewQueueQueryInput): string {
    const params = new URLSearchParams();
    for (const [k, v] of Object.entries(query)) if (v !== undefined && v !== '') params.set(k, String(v));
    return params.toString();
  }

  private async uploadBrandAsset(brandId: string, file: File, path: 'logo' | 'image'): Promise<IBrand> {
    const form = new FormData();
    form.append('file', file);
    const res = await this.send(`/admin/catalog/brands/${brandId}/${path}`, (token) => ({
      method: 'POST',
      headers: token ? { Authorization: `Bearer ${token}` } : undefined,
      body: form,
    }));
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

  sampleGoldForReview(mode: GoldReviewModeEnum, chain?: string, limit?: number, offset?: number): Promise<IPage<IReviewGoldProduct>> {
    const query = new URLSearchParams({ mode });
    if (chain) query.set('chain', chain);
    if (limit) query.set('limit', String(limit));
    if (offset) query.set('offset', String(offset));
    return this.get(`/admin/review/gold?${query.toString()}`);
  }

  sampleSilverForReview(
    mode: SilverReviewModeEnum,
    chain?: string,
    limit?: number,
    offset?: number,
    search?: string,
  ): Promise<IPage<IReviewSilverProduct>> {
    const query = new URLSearchParams({ mode });
    if (chain) query.set('chain', chain);
    if (search) query.set('search', search);
    if (limit) query.set('limit', String(limit));
    if (offset) query.set('offset', String(offset));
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

  /** runs of the given kinds (all when left out) in one list, newest first */
  listRuns(opts: TAllRunsQueryInput = {}): Promise<IPage<TPipelineRunEntry>> {
    const query = new URLSearchParams(this.runsQuery(opts));
    if (opts.kinds?.length) query.set('kinds', opts.kinds.join(','));
    return this.get(`/admin/runs?${query.toString()}`);
  }

  listIngestRuns(opts: TPipelineRunsQueryInput = {}): Promise<IPage<IIngestRun>> {
    return this.get(`/admin/runs/ingest?${this.runsQuery(opts)}`);
  }

  listSilverRuns(opts: TPipelineRunsQueryInput = {}): Promise<IPage<ISilverRun>> {
    return this.get(`/admin/runs/silver?${this.runsQuery(opts)}`);
  }

  listGoldRuns(opts: TPipelineRunsQueryInput = {}): Promise<IPage<IGoldRun>> {
    return this.get(`/admin/runs/gold?${this.runsQuery(opts)}`);
  }

  /** one day's per-chain board (Skopje date; today when left out) */
  listIngestChainStores(runId: string, chain: string): Promise<IIngestChainStore[]> {
    return this.get(`/admin/runs/ingest/${encodeURIComponent(runId)}/chains/${encodeURIComponent(chain)}/stores`);
  }

  getRunsDay(day?: string): Promise<IRunsDay> {
    return this.get(`/admin/runs/day${day ? `?day=${encodeURIComponent(day)}` : ''}`);
  }

  private runsQuery(opts: TPipelineRunsQueryInput): string {
    const query = new URLSearchParams(this.page(opts.limit, opts.offset));
    if (opts.chain) query.set('chain', opts.chain);
    if (opts.failedOnly) query.set('failedOnly', 'true');
    if (opts.job) query.set('job', opts.job);
    if (opts.activeOnly) query.set('activeOnly', 'true');
    return query.toString();
  }

  listSilverRunItems(runId: string, limit?: number, offset?: number): Promise<IPage<ISilverRunItem>> {
    return this.get(`/admin/runs/silver/${runId}/items?${this.page(limit, offset)}`);
  }

  listGoldRunItems(runId: string, opts: { limit?: number; offset?: number; kind?: string } = {}): Promise<IPage<IGoldRunItem>> {
    const query = new URLSearchParams(this.page(opts.limit, opts.offset));
    if (opts.kind) query.set('kind', opts.kind);
    return this.get(`/admin/runs/gold/${runId}/items?${query.toString()}`);
  }

  getReviewQueueCounts(): Promise<IReviewQueueCounts> {
    return this.get('/admin/to-review/counts');
  }

  listCategoryConflicts(limit?: number, offset?: number): Promise<IPage<ICategoryConflict>> {
    return this.get(`/admin/to-review/categories?${this.page(limit, offset)}`);
  }

  resolveCategoryConflict(goldProductId: string, body: TResolveCategoryConflictInput): Promise<{ moved: number }> {
    return this.post(`/admin/to-review/categories/${goldProductId}`, body);
  }

  listEnglishNameReviews(query: TReviewQueueQueryInput = {}): Promise<IPage<IEnglishNameReview>> {
    return this.get(`/admin/to-review/english-names?${this.queueQuery(query)}`);
  }

  resolveEnglishName(silverProductId: string, body: TResolveEnglishNameInput): Promise<{ id: string }> {
    return this.post(`/admin/to-review/english-names/${silverProductId}`, body);
  }

  listProductNameReviews(query: TReviewQueueQueryInput = {}): Promise<IPage<IProductNameReview>> {
    return this.get(`/admin/to-review/names?${this.queueQuery(query)}`);
  }

  resolveProductName(silverProductId: string, body: TResolveProductNameInput): Promise<{ id: string }> {
    return this.post(`/admin/to-review/names/${silverProductId}`, body);
  }

  listSizeReviews(limit?: number, offset?: number): Promise<IPage<ISizeReview>> {
    return this.get(`/admin/to-review/sizes?${this.page(limit, offset)}`);
  }

  resolveSizeReview(goldProductId: string, body: TResolveSizeReviewInput): Promise<{ members: number }> {
    return this.post(`/admin/to-review/sizes/${goldProductId}`, body);
  }

  /** gold products with listings to check, paged by product; filterCounts
   *  counts products per flag reason (same search and chain) */
  listListingChecks(query: TReviewQueueQueryInput = {}): Promise<IAdminPage<IListingCheckGroup>> {
    return this.get(`/admin/to-review/listings?${this.queueQuery(query)}`);
  }

  resolveListingCheck(
    silverProductId: string,
    body: TResolveListingCheckInput,
  ): Promise<{ id: string; goldProductId: string }> {
    return this.post(`/admin/to-review/listings/${silverProductId}`, body);
  }

  /** held gold; filterCounts counts products per release blocker */
  listHeldGold(query: TReviewQueueQueryInput = {}): Promise<IAdminPage<IHeldGold>> {
    return this.get(`/admin/to-review/held-gold?${this.queueQuery(query)}`);
  }

  /** To review > Store hours; filterCounts counts stores per reason */
  listStoreHoursReview(query: TReviewQueueQueryInput = {}): Promise<IAdminPage<IStoreHoursReviewItem>> {
    return this.get(`/admin/to-review/store-hours?${this.queueQuery(query)}`);
  }

  /** a person's week for one store (replaces its manual hours) */
  setStoreHours(storeId: string, body: TSetStoreHoursInput): Promise<{ storeId: string; days: number }> {
    return this.post(`/admin/to-review/store-hours/${storeId}`, body);
  }

  listImageSuggestions(limit?: number, offset?: number): Promise<IPage<IGoldImageSuggestionGroup>> {
    return this.get(`/admin/catalog/image-suggestions?${this.page(limit, offset)}`);
  }

  /** To review > Broken photo: gold images on a local path the site can't show */
  listBrokenImages(limit = 20, offset = 0): Promise<IPage<IGoldImageSuggestionGroup>> {
    return this.get(`/admin/catalog/image-suggestions/broken?limit=${limit}&offset=${offset}`);
  }

  listMissingImages(query: TMissingImagesQueryInput = {}): Promise<IPage<IGoldImageSuggestionGroup>> {
    const params = new URLSearchParams();
    for (const [k, v] of Object.entries(query)) if (v !== undefined) params.set(k, String(v));
    return this.get(`/admin/catalog/image-suggestions/missing?${params}`);
  }

  decideImageSuggestion(id: string, body: TDecideImageSuggestionInput): Promise<IImageSuggestionDecision> {
    return this.post(`/admin/catalog/image-suggestions/${id}`, body);
  }

  listBrandImageSuggestions(limit?: number, offset?: number): Promise<IPage<IBrandImageSuggestionGroup>> {
    return this.get(`/admin/catalog/brand-image-suggestions?${this.page(limit, offset)}`);
  }

  decideBrandImageSuggestion(id: string, body: TDecideBrandImageSuggestionInput): Promise<IBrandImageSuggestionDecision> {
    return this.post(`/admin/catalog/brand-image-suggestions/${id}`, body);
  }

  createBrand(body: TCreateBrandInput): Promise<IBrand> {
    return this.post('/admin/catalog/brands', body);
  }

  /** Admin > Users: people's accounts, newest first */
  pageUsers(query: Partial<TAdminListQuery>): Promise<IAdminPage<IAdminUser, AdminUserFilterEnum>> {
    return this.get(`/admin/users/page${toQuery(query)}`);
  }

  /** role, or disable / enable (disabling signs the user out) */
  updateUser(userId: string, body: TUpdateAdminUserInput): Promise<IAdminUser> {
    return this.patch(`/admin/users/${userId}`, body);
  }

  /** Admin > Traffic: the public API's visitors over the last days, who took most first */
  pageTrafficVisitors(query: Partial<TTrafficVisitorsQuery>): Promise<IAdminPage<ITrafficVisitor, TrafficFilterEnum>> {
    return this.get(`/admin/traffic/visitors${toQuery(query)}`);
  }

  /** the busiest routes over the last days */
  listTrafficRoutes(query: Partial<TTrafficRoutesQuery>): Promise<ITrafficRoute[]> {
    return this.get(`/admin/traffic/routes${toQuery(query)}`);
  }

  listTrafficBlocks(): Promise<ITrafficBlock[]> {
    return this.get('/admin/traffic/blocks');
  }

  /** blocks an address (or one browser on it) from the public API, within a minute */
  createTrafficBlock(body: TCreateTrafficBlockInput): Promise<ITrafficBlock> {
    return this.post('/admin/traffic/blocks', body);
  }

  deleteTrafficBlock(id: string): Promise<void> {
    return this.delete(`/admin/traffic/blocks/${id}`);
  }

  /** Admin > Collections: every seasonal collection, with its corrections' counts */
  listAdminCollections(): Promise<IAdminCollection[]> {
    return this.get('/admin/collections');
  }

  /** one collection's products: what it shows, added, taken out, or any product (to add) */
  pageAdminCollectionProducts(slug: string, query: Partial<TAdminCollectionProductsQuery>): Promise<IAdminPage<IAdminCollectionProduct>> {
    return this.get(`/admin/collections/${slug}/products${toQuery(query)}`);
  }

  /** add a product to a collection (true) or take it out (false) */
  setCollectionProduct(slug: string, goldProductId: string, included: boolean): Promise<IAdminCollectionProduct> {
    return this.post(`/admin/collections/${slug}/products/${goldProductId}`, { included });
  }

  /** drop a correction: the collection's rule decides again */
  clearCollectionProduct(slug: string, goldProductId: string): Promise<void> {
    return this.delete(`/admin/collections/${slug}/products/${goldProductId}`);
  }

  /** deletes a user-role account and everything it holds */
  deleteUser(userId: string): Promise<void> {
    return this.delete(`/admin/users/${userId}`);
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

  async uploadManufacturerLogo(manufacturerId: string, file: File): Promise<IManufacturer> {
    const form = new FormData();
    form.append('file', file);
    const res = await this.send(`/admin/catalog/manufacturers/${manufacturerId}/logo`, (token) => ({
      method: 'POST',
      headers: token ? { Authorization: `Bearer ${token}` } : undefined,
      body: form,
    }));
    if (!res.ok) {
      const body = await res.json().catch(() => undefined);
      throw new ApiError(res.status, body);
    }
    return res.json() as Promise<IManufacturer>;
  }

  getManufacturerBrands(manufacturerId: string, limit?: number, offset?: number): Promise<IPage<IBrand>> {
    return this.get(`/admin/catalog/manufacturers/${manufacturerId}/brands?${this.page(limit, offset)}`);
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

  // --- admin data lists (search, quick filters, pages) ---

  /** the chain page: its stores with hours and status */
  pageChainStores(slug: string, query: Partial<TAdminListQuery>): Promise<IAdminPage<IChainStoreAdmin>> {
    return this.get(`/admin/chains/${slug}/stores${toQuery(query)}`);
  }

  /** a person sets a store open / temporarily / permanently closed */
  setStoreStatus(storeId: string, body: TUpdateStoreStatusInput): Promise<{ storeId: string; businessStatus: string }> {
    return this.patch(`/admin/chains/stores/${storeId}/status`, body);
  }

  /** whether a store is in a mall (Sundays and holidays without hours of its own) */
  setStoreMall(storeId: string, body: TUpdateStoreMallInput): Promise<{ storeId: string; inMall: boolean }> {
    return this.patch(`/admin/chains/stores/${storeId}/mall`, body);
  }

  /** a person moves a store's pin (and may fix its street) */
  setStoreLocation(storeId: string, body: TUpdateStoreLocationInput): Promise<{ storeId: string; lat: number; lng: number }> {
    return this.patch(`/admin/chains/stores/${storeId}/location`, body);
  }

  pageChains(query: Partial<TAdminListQuery>): Promise<IAdminPage<IChain>> {
    return this.get(`/admin/chains/page${toQuery(query)}`);
  }

  pageBrands(query: Partial<TAdminListQuery>): Promise<IAdminPage<IBrand>> {
    return this.get(`/admin/catalog/brands/page${toQuery(query)}`);
  }

  pageManufacturers(query: Partial<TAdminListQuery>): Promise<IAdminPage<IManufacturer>> {
    return this.get(`/admin/catalog/manufacturers/page${toQuery(query)}`);
  }

  pageSilver(query: Partial<TAdminSilverListQuery>): Promise<IAdminPage<IAdminSilverRow>> {
    return this.get(`/admin/silver${toQuery(query)}`);
  }

  getSilver(id: string): Promise<IAdminSilverDetail> {
    return this.get(`/admin/silver/${id}`);
  }

  updateSilver(id: string, body: TUpdateAdminSilverInput): Promise<IAdminSilverDetail> {
    return this.patch(`/admin/silver/${id}`, body);
  }

  pageGold(query: Partial<TAdminGoldListQuery>): Promise<IAdminPage<IAdminGoldRow>> {
    return this.get(`/admin/gold${toQuery(query)}`);
  }

  getGold(id: string): Promise<IAdminGoldDetail> {
    return this.get(`/admin/gold/${id}`);
  }

  updateGold(id: string, body: TUpdateAdminGoldInput): Promise<IAdminGoldDetail> {
    return this.patch(`/admin/gold/${id}`, body);
  }

  checkGoldLink(goldId: string, silverId: string): Promise<IAdminLinkCheck> {
    return this.get(`/admin/gold/${goldId}/link-check/${silverId}`);
  }

  linkGoldListing(goldId: string, silverProductId: string): Promise<IAdminGoldDetail> {
    return this.post(`/admin/gold/${goldId}/members`, { silverProductId });
  }

  /** the listing leaves for a gold product of its own; returns its id */
  unlinkGoldListing(goldId: string, silverId: string): Promise<{ goldProductId: string }> {
    return this.delete(`/admin/gold/${goldId}/members/${silverId}`);
  }

  /** Pack contents: each call returns the pack's whole detail */
  addGoldPackItem(goldId: string, body: TCreateGoldPackItemInput): Promise<IAdminGoldDetail> {
    return this.post(`/admin/gold/${goldId}/pack-items`, body);
  }

  updateGoldPackItem(goldId: string, itemId: string, body: TUpdateGoldPackItemInput): Promise<IAdminGoldDetail> {
    return this.patch(`/admin/gold/${goldId}/pack-items/${itemId}`, body);
  }

  deleteGoldPackItem(goldId: string, itemId: string): Promise<IAdminGoldDetail> {
    return this.delete(`/admin/gold/${goldId}/pack-items/${itemId}`);
  }

  /** several listings leave together for one new gold product */
  splitGoldListings(goldId: string, silverProductIds: string[]): Promise<{ goldProductId: string }> {
    return this.post(`/admin/gold/${goldId}/split`, { silverProductIds });
  }

  listChains(): Promise<IChain[]> {
    return this.get('/admin/chains');
  }

  updateChain(chainId: string, body: TUpdateChainInput): Promise<IChain> {
    return this.patch(`/admin/chains/${chainId}`, body);
  }

  queueChainIngest(chainId: string): Promise<IChainIngestRequest> {
    return this.post(`/admin/chains/${chainId}/ingest`, {});
  }

  stopChainIngest(chainId: string): Promise<IChainIngestStop> {
    return this.post(`/admin/chains/${chainId}/ingest/stop`, {});
  }

  // same multipart-bypass reasoning as uploadBrandAsset above.
  private async uploadChainAsset(chainId: string, file: File, path: 'logo'): Promise<IChain> {
    const form = new FormData();
    form.append('file', file);
    const res = await this.send(`/admin/chains/${chainId}/${path}`, (token) => ({
      method: 'POST',
      headers: token ? { Authorization: `Bearer ${token}` } : undefined,
      body: form,
    }));
    if (!res.ok) {
      const body = await res.json().catch(() => undefined);
      throw new ApiError(res.status, body);
    }
    return res.json() as Promise<IChain>;
  }

  uploadChainLogo(chainId: string, file: File): Promise<IChain> {
    return this.uploadChainAsset(chainId, file, 'logo');
  }
}

/** `?a=1&b=x` from the set values of a query object, or '' */
function toQuery(query: object): string {
  const params = new URLSearchParams();
  for (const [key, value] of Object.entries(query)) {
    if (value !== undefined && value !== null && value !== '') params.set(key, String(value));
  }
  const qs = params.toString();
  return qs ? `?${qs}` : '';
}
