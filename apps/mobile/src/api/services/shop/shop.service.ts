import type { TShopPlanInput, TShopRouteInput } from '@smetka/validation';

import { apiClient } from '@/api/api-client';

export const getShopTowns = () => apiClient.shopTowns();

export const getShopPlan = (input: TShopPlanInput) => apiClient.shopPlan(input);

export const getShopRoute = (input: TShopRouteInput) => apiClient.shopRoute(input);
