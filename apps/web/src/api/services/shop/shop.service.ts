import { priceBatches, PRICE_PAGE_SIZE } from './list-prices';
import type { TShopPlanInput, TShopRouteInput } from '@smetka/validation';

import { apiClient } from '@/api/api-client';

export const getShopPlan = (input: TShopPlanInput) => apiClient.shopPlan(input);

export const getShopTowns = () => apiClient.shopTowns();

export const getShopRoute = (input: TShopRouteInput) => apiClient.shopRoute(input);

// the shopping list's lines, priced like the product cards
export const getListProducts = async (ids: string[]) => {
  const pages = await Promise.all(
    priceBatches(ids).map((batch) => apiClient.getLandingProducts({ ids: batch.join(','), pageSize: PRICE_PAGE_SIZE })),
  );
  return { items: pages.flatMap((page) => page.items) };
};
