import { priceCheckLoader } from '@smetka/api-client';
import type { TLandingBrandDirectoryQuery, TLandingBrandsQuery, TLandingCompanyDealsQuery, TLandingCompanyDirectoryQuery, TLandingDealsQuery, TLandingProductsQuery, TLandingSimilarQuery } from '@smetka/validation';

import { apiClient } from '@/api/api-client';

export const getLandingHero = () => apiClient.getLandingHero();

export const getLandingHeroChains = () => apiClient.getLandingHeroChains();

export const getLandingDeals = () => apiClient.getLandingDeals();

export const getLandingDealsPage = (query: Partial<TLandingDealsQuery>) => apiClient.getLandingDealsPage(query);

export const getLandingProducts = (query: Partial<TLandingProductsQuery>) => apiClient.getLandingProducts(query);

export const getLandingBrands = (query: Partial<TLandingBrandsQuery>) => apiClient.getLandingBrands(query);

export const getBrandPage = (id: string) => apiClient.getBrandPage(id);

export const getCompanyPage = (id: string) => apiClient.getCompanyPage(id);

export const getCompanyDeals = (id: string, query: Partial<TLandingCompanyDealsQuery>) => apiClient.getCompanyDeals(id, query);

export const getProductPage = (id: string) => apiClient.getProductPage(id);

export const getChainPage = (slug: string) => apiClient.getChainPage(slug);

export const getChainDirectory = () => apiClient.getChainDirectory();

export const getCompanyDirectory = (query: Partial<TLandingCompanyDirectoryQuery>) => apiClient.getCompanyDirectory(query);
export const getBrandDirectory = (query: Partial<TLandingBrandDirectoryQuery>) => apiClient.getLandingBrandDirectory(query);

export const getBrandRows = () => apiClient.getLandingBrandRows();
export const getProductRows = (departmentId?: string, brandId?: string, q?: string) =>
  apiClient.getLandingProductRows({ departmentId, brandId, q });
export const getProductStores = (id: string) => apiClient.getProductStores(id);
export const getProductPriceHistory = (id: string) => apiClient.getProductPriceHistory(id);

export const getSimilarProducts = (id: string, query: Partial<TLandingSimilarQuery>) => apiClient.getLandingSimilarProducts(id, query);
export const getSimilarOptions = (id: string) => apiClient.getLandingSimilarOptions(id);

export const getCollections = () => apiClient.getCollections();

export const getCollectionPage = (slug: string) => apiClient.getCollectionPage(slug);

/** one card's price check; cards that appear together share a request */
export const loadPriceCheck = priceCheckLoader((ids) => apiClient.getProductPriceChecks(ids));
