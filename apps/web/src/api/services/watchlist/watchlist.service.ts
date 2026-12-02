import type { TLandingProductsQuery } from '@smetka/validation';

import { apiClient } from '@/api/api-client';

export const getWatchlistIds = () => apiClient.getWatchlistIds();

export const followProduct = (goldProductId: string) => apiClient.followProduct(goldProductId);

export const unfollowProduct = (goldProductId: string) => apiClient.unfollowProduct(goldProductId);

export const getWatchlistProducts = (query: Partial<TLandingProductsQuery>) => apiClient.getWatchlistProducts(query);
