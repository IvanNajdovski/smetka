import type { TLandingBrandsQuery, TLandingDealsQuery, TLandingProductsQuery } from '@smetka/validation';

import { apiClient } from '@/api/api-client';

export const getLandingHero = () => apiClient.getLandingHero();

export const getLandingHeroChains = () => apiClient.getLandingHeroChains();

export const getLandingDeals = () => apiClient.getLandingDeals();

export const getLandingDealsPage = (query: Partial<TLandingDealsQuery>) => apiClient.getLandingDealsPage(query);

export const getLandingProducts = (query: Partial<TLandingProductsQuery>) => apiClient.getLandingProducts(query);

export const getLandingBrands = (query: Partial<TLandingBrandsQuery>) => apiClient.getLandingBrands(query);

export const getBrandPage = (id: string) => apiClient.getBrandPage(id);

export const getProductPage = (id: string) => apiClient.getProductPage(id);

export const getChainPage = (slug: string) => apiClient.getChainPage(slug);
