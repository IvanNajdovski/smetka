import { priceCheckLoader } from '@smetka/api-client';
import type { TLandingBrandDirectoryQuery, TLandingDealsQuery, TLandingProductsQuery } from '@smetka/validation';

import { apiClient } from '@/api/api-client';

export const getProducts = (query: Partial<TLandingProductsQuery>) => apiClient.getLandingProducts(query);

export const getProductPage = (id: string) => apiClient.getProductPage(id);

/** where a merged-away product went (404 when nowhere) */
export const getProductRedirect = (id: string) => apiClient.getProductRedirect(id);

/** every department, or with `departmentId` its subcategories (each with a few products) */
export const getProductRows = (departmentId?: string) =>
  apiClient.getLandingProductRows(departmentId ? { departmentId } : {});

export const getProductStores = (id: string) => apiClient.getProductStores(id);

export const getProductPriceCheck = (id: string) => apiClient.getProductPriceCheck(id);

export const getDeals = () => apiClient.getLandingDeals();

export const getDealsPage = (query: Partial<TLandingDealsQuery>) => apiClient.getLandingDealsPage(query);

export const getBrandDirectory = (query: Partial<TLandingBrandDirectoryQuery>) =>
  apiClient.getLandingBrandDirectory(query);

export const getBrandPage = (id: string) => apiClient.getBrandPage(id);

export const getChainDirectory = () => apiClient.getChainDirectory();

export const getChainPage = (slug: string) => apiClient.getChainPage(slug);

/** the seasonal collections, the ones in season first */
export const getCollections = () => apiClient.getCollections();

export const getCollectionPage = (slug: string) => apiClient.getCollectionPage(slug);

export const getCheaper = (id: string) => apiClient.getLandingSimilarProducts(id, { by: 'cheaper', pageSize: 6 });
export const getHighlights = () => apiClient.getLandingHero();

/** one card's price check; cards that appear together share a request */
export const loadPriceCheck = priceCheckLoader((ids) => apiClient.getProductPriceChecks(ids));
