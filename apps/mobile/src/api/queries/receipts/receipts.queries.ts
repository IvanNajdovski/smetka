import { useInfiniteQuery, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';

import * as receiptsService from '@/api/services/receipts/receipts.service';

const RECEIPTS_PAGE_SIZE = 20;

export const RECEIPTS_QUERY_KEY = ['receipts'];
export const SPENDING_QUERY_KEY = ['spending'];

export const useReceiptsInfiniteQuery = () =>
  useInfiniteQuery({
    queryKey: RECEIPTS_QUERY_KEY,
    initialPageParam: 0,
    queryFn: ({ pageParam }) =>
      receiptsService.listReceipts({ limit: RECEIPTS_PAGE_SIZE, offset: pageParam }),
    getNextPageParam: (lastPage) =>
      lastPage.hasMore ? lastPage.offset + lastPage.items.length : undefined,
  });

export const useReceiptQuery = (receiptId: string) =>
  useQuery({
    queryKey: [...RECEIPTS_QUERY_KEY, receiptId],
    queryFn: () => receiptsService.getReceipt(receiptId),
  });

export const useSpendingQuery = () =>
  useQuery({ queryKey: SPENDING_QUERY_KEY, queryFn: receiptsService.getSpendingSummary });

export const useUploadReceiptMutation = () => {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: receiptsService.uploadReceipt,
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: RECEIPTS_QUERY_KEY });
      void queryClient.invalidateQueries({ queryKey: SPENDING_QUERY_KEY });
    },
  });
};
