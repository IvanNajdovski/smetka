import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';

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

const WATCHLIST_QUIET_QUERY_KEY = ['watchlist', 'quiet'];

// followed products with notifications off (the bell on My products)
export const useWatchlistQuietQuery = (enabled: boolean) =>
  useQuery({
    queryKey: WATCHLIST_QUIET_QUERY_KEY,
    queryFn: watchlistService.getWatchlistQuietIds,
    enabled,
    staleTime: 5 * 60 * 1000,
  });

// the bell: flips straight away, back if the request fails
export const useSetNotifyMutation = () => {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ goldProductId, notify }: { goldProductId: string; notify: boolean }) =>
      watchlistService.setWatchlistNotify(goldProductId, notify),
    onMutate: async ({ goldProductId, notify }) => {
      await queryClient.cancelQueries({ queryKey: WATCHLIST_QUIET_QUERY_KEY });
      const previous = queryClient.getQueryData<string[]>(WATCHLIST_QUIET_QUERY_KEY);
      queryClient.setQueryData<string[]>(WATCHLIST_QUIET_QUERY_KEY, (ids = []) =>
        notify ? ids.filter((id) => id !== goldProductId) : [...new Set([...ids, goldProductId])],
      );
      return { previous };
    },
    onError: (_error, _vars, context) => {
      queryClient.setQueryData(WATCHLIST_QUIET_QUERY_KEY, context?.previous);
    },
    onSettled: () => queryClient.invalidateQueries({ queryKey: WATCHLIST_QUIET_QUERY_KEY }),
  });
};

// follow or unfollow; the heart flips straight away and flips back if the
// request fails
export const useToggleFollowMutation = () => {
  const queryClient = useQueryClient();
  return useMutation({
    mutationKey: WATCHLIST_TOGGLE_KEY,
    mutationFn: ({ goldProductId, follow, notify }: { goldProductId: string; follow: boolean; notify?: boolean }) =>
      follow ? watchlistService.followProduct(goldProductId, notify) : watchlistService.unfollowProduct(goldProductId),
    onSuccess: async (_data, { goldProductId, follow, notify }) => {
      if (!follow || notify === undefined) return;
      await queryClient.cancelQueries({ queryKey: WATCHLIST_QUIET_QUERY_KEY });
      queryClient.setQueryData<string[]>(WATCHLIST_QUIET_QUERY_KEY, (ids) =>
        ids && (notify ? ids.filter((id) => id !== goldProductId) : [...new Set([...ids, goldProductId])]),
      );
    },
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
      void queryClient.invalidateQueries({ queryKey: WATCHLIST_QUIET_QUERY_KEY });
      queryClient.invalidateQueries({ queryKey: WATCHLIST_IDS_QUERY_KEY });
      // My products drops an unfollowed one
      queryClient.invalidateQueries({ queryKey: ['watchlist', 'products'] });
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
        goldProductIds.filter((id) => !followed.has(id)).map((id) => watchlistService.followScannedProduct(id)),
      );
    },
    onSettled: () => {
      void queryClient.invalidateQueries({ queryKey: WATCHLIST_QUIET_QUERY_KEY });
      queryClient.invalidateQueries({ queryKey: WATCHLIST_IDS_QUERY_KEY });
      queryClient.invalidateQueries({ queryKey: ['watchlist', 'products'] });
    },
  });
};

// My products by category: a row per department of the followed products,
// or one department's subcategories (under ['watchlist', 'products'], so an
// unfollow refreshes them too)
export const useWatchlistProductRowsQuery = (departmentId: string | undefined, enabled: boolean) =>
  useQuery({
    queryKey: ['watchlist', 'products', 'rows', departmentId ?? 'all'],
    enabled,
    placeholderData: keepPreviousData,
    queryFn: () => watchlistService.getWatchlistProductRows(departmentId),
  });
