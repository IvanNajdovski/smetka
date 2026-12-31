import { useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';

import { RECEIPTS_QUERY_KEY, SPENDING_QUERY_KEY } from '@/api/queries/receipts/receipts.queries';
import { SHOP_PLAN_QUERY_KEY } from '@/api/queries/shop/shop.queries';

/** Home's pull to refresh: the spending, what comes from the receipts and the lists' best trips */
export const useRefreshHome = () => {
  const queryClient = useQueryClient();
  const [isRefreshing, setIsRefreshing] = useState(false);

  const refresh = async () => {
    setIsRefreshing(true);
    await Promise.all(
      [SPENDING_QUERY_KEY, RECEIPTS_QUERY_KEY, SHOP_PLAN_QUERY_KEY].map((queryKey) => queryClient.invalidateQueries({ queryKey })),
    );
    setIsRefreshing(false);
  };

  return { isRefreshing, refresh };
};
