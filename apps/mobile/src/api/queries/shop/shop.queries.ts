import type { TShopPlanInput, TShopRouteInput } from '@smetka/validation';
import { useMutation, useQuery } from '@tanstack/react-query';

import * as shopService from '@/api/services/shop/shop.service';

export const SHOP_PLAN_QUERY_KEY = ['shop', 'plan'];

export const useShopTownsQuery = (enabled: boolean) =>
  useQuery({ queryKey: ['shop', 'towns'], queryFn: shopService.getShopTowns, enabled, staleTime: 60 * 60 * 1000 });

/** "where to buy": the list over 1, 2 and 3 stores near a location or in a town */
export const useShopPlanMutation = () => useMutation({ mutationFn: shopService.getShopPlan });

/** the same plan as a query: Home's cheapest store for the list, refetched when the list or place changes */
export const useShopPlanQuery = (input: TShopPlanInput | undefined) =>
  useQuery({
    queryKey: [...SHOP_PLAN_QUERY_KEY, input],
    queryFn: () => shopService.getShopPlan(input as TShopPlanInput),
    enabled: Boolean(input && input.items.length > 0),
    staleTime: 10 * 60 * 1000,
  });

export const useShopRouteQuery = (input: TShopRouteInput | undefined) =>
  useQuery({
    queryKey: ['shop', 'route', input],
    queryFn: () => shopService.getShopRoute(input!),
    enabled: !!input,
    retry: false,
    staleTime: 10 * 60 * 1000,
  });
