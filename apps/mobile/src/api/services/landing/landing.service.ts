import type { TLandingProductsQuery } from '@smetka/validation';

import { apiClient } from '@/api/api-client';

export const getProducts = (query: Partial<TLandingProductsQuery>) => apiClient.getLandingProducts(query);

export const getProductPage = (id: string) => apiClient.getProductPage(id);

export const getProductStores = (id: string) => apiClient.getProductStores(id);
