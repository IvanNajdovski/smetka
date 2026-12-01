import type { TLandingProductsQuery, TShopPlanInput, TShopRouteInput } from '@smetka/validation';

import { apiClient } from '@/api/api-client';

export const getWatchlistIds = () => apiClient.getWatchlistIds();

export const followProduct = (goldProductId: string) => apiClient.followProduct(goldProductId);

export const unfollowProduct = (goldProductId: string) => apiClient.unfollowProduct(goldProductId);

export const getWatchlistProducts = (query: Partial<TLandingProductsQuery>) => apiClient.getWatchlistProducts(query);

export const getShopPlan = (input: TShopPlanInput) => apiClient.shopPlan(input);

export const getShopList = () => apiClient.shopList();

export const getShopTowns = () => apiClient.shopTowns();

export const getShopRoute = (input: TShopRouteInput) => apiClient.shopRoute(input);
