import type {
  TLandingBrandDirectoryQuery,
  TLandingDealsQuery,
  TLandingProductsQuery,
} from '@smetka/validation';

import { apiClient } from '@/api/api-client';

export const getProducts = (query: Partial<TLandingProductsQuery>) => apiClient.getLandingProducts(query);

export const getProductPage = (id: string) => apiClient.getProductPage(id);

export const getProductStores = (id: string) => apiClient.getProductStores(id);

export const getDeals = () => apiClient.getLandingDeals();

export const getDealsPage = (query: Partial<TLandingDealsQuery>) => apiClient.getLandingDealsPage(query);

export const getBrandDirectory = (query: Partial<TLandingBrandDirectoryQuery>) =>
  apiClient.getLandingBrandDirectory(query);

export const getBrandPage = (id: string) => apiClient.getBrandPage(id);

export const getChainDirectory = () => apiClient.getChainDirectory();

export const getChainPage = (slug: string) => apiClient.getChainPage(slug);
