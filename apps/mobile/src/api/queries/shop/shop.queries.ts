import { useMutation, useQuery } from '@tanstack/react-query';

import * as shopService from '@/api/services/shop/shop.service';

export const useShopTownsQuery = (enabled: boolean) =>
  useQuery({ queryKey: ['shop', 'towns'], queryFn: shopService.getShopTowns, enabled, staleTime: 60 * 60 * 1000 });

/** "where to buy": the list over 1, 2 and 3 stores near a location or in a town */
export const useShopPlanMutation = () => useMutation({ mutationFn: shopService.getShopPlan });
