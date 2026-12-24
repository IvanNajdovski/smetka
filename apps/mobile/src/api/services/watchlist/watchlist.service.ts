import type { TLandingProductsQuery } from '@smetka/validation';

import { apiClient } from '@/api/api-client';

export const getWatchlistIds = () => apiClient.getWatchlistIds();

export const getWatchlistQuietIds = () => apiClient.getWatchlistQuietIds();

export const getWatchlistProducts = (query: Partial<TLandingProductsQuery>) => apiClient.getWatchlistProducts(query);

export const followProduct = (goldProductId: string, notify?: boolean) => apiClient.followProduct(goldProductId, notify);

export const unfollowProduct = (goldProductId: string) => apiClient.unfollowProduct(goldProductId);

export const setWatchlistNotify = (goldProductId: string, notify: boolean) =>
  apiClient.setWatchlistNotify(goldProductId, notify);
