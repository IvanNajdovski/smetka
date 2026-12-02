import type { TShopPlanInput, TShopRouteInput } from '@smetka/validation';

import { apiClient } from '@/api/api-client';

export const getShopPlan = (input: TShopPlanInput) => apiClient.shopPlan(input);

export const getShopTowns = () => apiClient.shopTowns();

export const getShopRoute = (input: TShopRouteInput) => apiClient.shopRoute(input);

// the shopping list's lines, priced like the product cards
export const getListProducts = (ids: string[]) => apiClient.getLandingProducts({ ids: ids.join(','), pageSize: 60 });
