import { useQuery } from '@tanstack/react-query';
import type { TShopPlanInput, TShopRouteInput } from '@smetka/validation';

import * as shopService from '@/api/services/shop/shop.service';

// the shopping list split over 1-3 stores; a changed list, quantity or
// place loads afresh (never an earlier plan on screen)
export const useShopPlanQuery = (input: TShopPlanInput | undefined) =>
  useQuery({
    queryKey: ['shop', 'plan', input],
    queryFn: () => shopService.getShopPlan(input as TShopPlanInput),
    enabled: Boolean(input),
    staleTime: 5 * 60 * 1000,
    placeholderData: (previous) => previous,
  });

export const useShopTownsQuery = (enabled: boolean) =>
  useQuery({
    queryKey: ['shop', 'towns'],
    queryFn: shopService.getShopTowns,
    enabled,
    staleTime: 60 * 60 * 1000,
  });

// a car route through the plan's stops (our own OSRM); empty when routing
// is off, and an error is treated the same: the map draws straight lines
export const useShopRouteQuery = (input: TShopRouteInput | undefined) =>
  useQuery({
    queryKey: ['shop', 'route', input],
    queryFn: () => shopService.getShopRoute(input as TShopRouteInput),
    enabled: Boolean(input),
    staleTime: 30 * 60 * 1000,
    retry: false,
  });

// the list's products with today's prices (sorted ids, so the order of adding doesn't refetch)
export const useListProductsQuery = (ids: string[]) => {
  const key = [...ids].sort();
  return useQuery({
    queryKey: ['shop', 'list-products', key],
    queryFn: () => shopService.getListProducts(key),
    enabled: key.length > 0,
    staleTime: 10 * 60 * 1000,
    placeholderData: (previous) => previous,
  });
};
