import { keepPreviousData, useInfiniteQuery, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';

import * as watchlistService from '@/api/services/watchlist/watchlist.service';

// apps/web's watchlist queries: the follow (heart) and the bell flip at
// once and flip back if the request fails

const WATCHLIST_IDS_QUERY_KEY = ['watchlist', 'ids'];
const WATCHLIST_QUIET_QUERY_KEY = ['watchlist', 'quiet'];
const WATCHLIST_PRODUCTS_QUERY_KEY = ['watchlist', 'products'];
const FIVE_MINUTES_MS = 5 * 60 * 1000;
const WATCHLIST_PAGE_SIZE = 24;

/** the followed gold ids (signed in only) */
export const useWatchlistIdsQuery = (enabled: boolean) =>
  useQuery({
    queryKey: WATCHLIST_IDS_QUERY_KEY,
    queryFn: watchlistService.getWatchlistIds,
    enabled,
    staleTime: FIVE_MINUTES_MS,
  });

/** followed products with notifications off (the bell) */
export const useWatchlistQuietQuery = (enabled: boolean) =>
  useQuery({
    queryKey: WATCHLIST_QUIET_QUERY_KEY,
    queryFn: watchlistService.getWatchlistQuietIds,
    enabled,
    staleTime: FIVE_MINUTES_MS,
  });

/** the followed products with today's prices, a page at a time */
export const useWatchlistProductsInfiniteQuery = () =>
  useInfiniteQuery({
    queryKey: WATCHLIST_PRODUCTS_QUERY_KEY,
    initialPageParam: 0,
    queryFn: ({ pageParam }) => watchlistService.getWatchlistProducts({ page: pageParam, pageSize: WATCHLIST_PAGE_SIZE }),
    getNextPageParam: (lastPage) =>
      (lastPage.page + 1) * lastPage.pageSize < lastPage.total ? lastPage.page + 1 : undefined,
    placeholderData: keepPreviousData,
  });

export const useToggleFollowMutation = () => {
  const queryClient = useQueryClient();
  return useMutation({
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
    onError: (_error, _vars, context) => queryClient.setQueryData(WATCHLIST_IDS_QUERY_KEY, context?.previous),
    onSettled: () => {
      void queryClient.invalidateQueries({ queryKey: WATCHLIST_QUIET_QUERY_KEY });
      void queryClient.invalidateQueries({ queryKey: WATCHLIST_IDS_QUERY_KEY });
      void queryClient.invalidateQueries({ queryKey: WATCHLIST_PRODUCTS_QUERY_KEY });
    },
  });
};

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
    onError: (_error, _vars, context) => queryClient.setQueryData(WATCHLIST_QUIET_QUERY_KEY, context?.previous),
    onSettled: () => queryClient.invalidateQueries({ queryKey: WATCHLIST_QUIET_QUERY_KEY }),
  });
};

/** the first 60 followed products, promotions first (Home's deals on my products); under the products key, so a follow refreshes it */
export const useWatchlistPromotionsQuery = (enabled: boolean) =>
  useQuery({
    queryKey: [...WATCHLIST_PRODUCTS_QUERY_KEY, 'first', 60],
    queryFn: () => watchlistService.getWatchlistProducts({ page: 0, pageSize: 60 }),
    enabled,
    staleTime: FIVE_MINUTES_MS,
  });

/** a saved receipt's ticked products, followed in one go (apps/web's followMany): skips those already followed */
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
      void queryClient.invalidateQueries({ queryKey: WATCHLIST_IDS_QUERY_KEY });
      void queryClient.invalidateQueries({ queryKey: WATCHLIST_PRODUCTS_QUERY_KEY });
    },
  });
};
