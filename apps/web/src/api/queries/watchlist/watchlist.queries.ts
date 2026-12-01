import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type { TShopPlanInput, TShopRouteInput } from '@smetka/validation';

import * as watchlistService from '@/api/services/watchlist/watchlist.service';

const WATCHLIST_IDS_QUERY_KEY = ['watchlist', 'ids'];
// My products reads the last toggle (for its "Undo") by this key
export const WATCHLIST_TOGGLE_KEY = ['watchlist', 'toggle'];

// the followed gold ids, for the hearts on product cards; logged-in only
export const useWatchlistIdsQuery = (enabled: boolean) =>
  useQuery({
    queryKey: WATCHLIST_IDS_QUERY_KEY,
    queryFn: watchlistService.getWatchlistIds,
    enabled,
    staleTime: 5 * 60 * 1000,
  });

// follow or unfollow; the heart flips straight away and flips back if the
// request fails
export const useToggleFollowMutation = () => {
  const queryClient = useQueryClient();
  return useMutation({
    mutationKey: WATCHLIST_TOGGLE_KEY,
    mutationFn: ({ goldProductId, follow }: { goldProductId: string; follow: boolean }) =>
      follow ? watchlistService.followProduct(goldProductId) : watchlistService.unfollowProduct(goldProductId),
    onMutate: async ({ goldProductId, follow }) => {
      await queryClient.cancelQueries({ queryKey: WATCHLIST_IDS_QUERY_KEY });
      const previous = queryClient.getQueryData<string[]>(WATCHLIST_IDS_QUERY_KEY);
      queryClient.setQueryData<string[]>(WATCHLIST_IDS_QUERY_KEY, (ids = []) =>
        follow ? [...new Set([...ids, goldProductId])] : ids.filter((id) => id !== goldProductId),
      );
      return { previous };
    },
    onError: (_error, _vars, context) => {
      queryClient.setQueryData(WATCHLIST_IDS_QUERY_KEY, context?.previous);
    },
    onSettled: () => {
      queryClient.invalidateQueries({ queryKey: WATCHLIST_IDS_QUERY_KEY });
      // My products drops an unfollowed one; Shop now's list gains a new one
      queryClient.invalidateQueries({ queryKey: ['watchlist', 'products'] });
      queryClient.invalidateQueries({ queryKey: ['watchlist', 'shop-list'] });
      queryClient.invalidateQueries({ queryKey: ['watchlist', 'shop-plan'] });
    },
  });
};

// follow several products at once (a scanned receipt's Save); the ones
// already followed are skipped
export const useFollowManyMutation = () => {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (goldProductIds: string[]) => {
      const followed = new Set(queryClient.getQueryData<string[]>(WATCHLIST_IDS_QUERY_KEY) ?? []);
      await Promise.all(
        goldProductIds.filter((id) => !followed.has(id)).map((id) => watchlistService.followProduct(id)),
      );
    },
    onSettled: () => {
      queryClient.invalidateQueries({ queryKey: WATCHLIST_IDS_QUERY_KEY });
      queryClient.invalidateQueries({ queryKey: ['watchlist', 'products'] });
      queryClient.invalidateQueries({ queryKey: ['watchlist', 'shop-list'] });
      queryClient.invalidateQueries({ queryKey: ['watchlist', 'shop-plan'] });
    },
  });
};

// "Shop now": the chosen products split over 1-3 stores; a changed product
// set or town loads afresh (never an earlier plan on screen)
export const useShopPlanQuery = (input: TShopPlanInput | undefined) =>
  useQuery({
    queryKey: ['watchlist', 'shop-plan', input],
    queryFn: () => watchlistService.getShopPlan(input as TShopPlanInput),
    enabled: Boolean(input),
    // always fresh: saved products and their names change
    staleTime: 0,
  });

// Shop now's "Select products": the saved products with their departments
export const useShopListQuery = () =>
  useQuery({
    queryKey: ['watchlist', 'shop-list'],
    queryFn: watchlistService.getShopList,
  });

export const useShopTownsQuery = (enabled: boolean) =>
  useQuery({
    queryKey: ['watchlist', 'shop-towns'],
    queryFn: watchlistService.getShopTowns,
    enabled,
    staleTime: 60 * 60 * 1000,
  });

// a car route through the plan's stops (our own OSRM); empty when routing
// is off, and an error is treated the same: the map draws straight lines
export const useShopRouteQuery = (input: TShopRouteInput | undefined) =>
  useQuery({
    queryKey: ['watchlist', 'shop-route', input],
    queryFn: () => watchlistService.getShopRoute(input as TShopRouteInput),
    enabled: Boolean(input),
    staleTime: 30 * 60 * 1000,
    retry: false,
  });
