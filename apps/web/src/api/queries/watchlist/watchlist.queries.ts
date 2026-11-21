import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';

import * as watchlistService from '@/api/services/watchlist/watchlist.service';

const WATCHLIST_IDS_QUERY_KEY = ['watchlist', 'ids'];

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
      // My products drops an unfollowed one
      queryClient.invalidateQueries({ queryKey: ['watchlist', 'products'] });
    },
  });
};
