import type { TShopPlanInput } from '@smetka/validation';

import { apiClient } from '@/api/api-client';

export const getShopTowns = () => apiClient.shopTowns();

export const getShopPlan = (input: TShopPlanInput) => apiClient.shopPlan(input);
