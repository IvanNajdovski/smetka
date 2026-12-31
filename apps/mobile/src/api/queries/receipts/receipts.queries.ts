import { keepPreviousData, useInfiniteQuery, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';

import * as receiptsService from '@/api/services/receipts/receipts.service';

const RECEIPTS_PAGE_SIZE = 20;

export const RECEIPTS_QUERY_KEY = ['receipts'];
export const SPENDING_QUERY_KEY = ['spending'];

export const useReceiptsInfiniteQuery = (enabled = true, filters: { q?: string; chainId?: string; month?: string } = {}) =>
  useInfiniteQuery({
    enabled,
    // under RECEIPTS_QUERY_KEY, so whatever refreshes the receipts refreshes every search
    queryKey: filters.q || filters.chainId || filters.month ? [...RECEIPTS_QUERY_KEY, 'list', filters] : RECEIPTS_QUERY_KEY,
    placeholderData: keepPreviousData,
    initialPageParam: 0,
    queryFn: ({ pageParam }) =>
      receiptsService.listReceipts({ limit: RECEIPTS_PAGE_SIZE, offset: pageParam, ...filters }),
    getNextPageParam: (lastPage) =>
      lastPage.hasMore ? lastPage.offset + lastPage.items.length : undefined,
  });

export const useReceiptQuery = (receiptId: string) =>
  useQuery({
    queryKey: [...RECEIPTS_QUERY_KEY, receiptId],
    queryFn: () => receiptsService.getReceipt(receiptId),
  });

export const useSpendingQuery = (enabled = true) =>
  useQuery({ queryKey: SPENDING_QUERY_KEY, queryFn: receiptsService.getSpendingSummary, enabled });

const spendingBreakdownOptions = (month: string, days?: number) => ({
  // under SPENDING_QUERY_KEY, so a new receipt refreshes it too
  queryKey: [...SPENDING_QUERY_KEY, 'breakdown', month, days ?? 'all'],
  queryFn: () => receiptsService.getSpendingBreakdown(month, days),
});

/**
 * One month by market and by category, and the month before it to compare with
 * (only its first `days` while this one is still running). The month before
 * is also loaded whole, so stepping to it doesn't wait.
 */
export const useSpendingBreakdownQuery = (month: string, before?: string, days?: number) => {
  const query = useQuery({ ...spendingBreakdownOptions(month), placeholderData: keepPreviousData });
  const isReady = query.isSuccess && !query.isPlaceholderData && before !== undefined;
  const compared = useQuery({ ...spendingBreakdownOptions(before ?? '', days), enabled: isReady, staleTime: 60_000 });
  useQuery({ ...spendingBreakdownOptions(before ?? ''), enabled: isReady, staleTime: 60_000 });
  return { ...query, before: compared.data };
};

/** the products behind one category that month; without one, the lines still to sort */
export const useSpendingItemsQuery = (month: string, categoryId?: string) =>
  useQuery({
    queryKey: [...SPENDING_QUERY_KEY, 'items', month, categoryId ?? 'unsorted'],
    queryFn: () => receiptsService.getSpendingItems(month, categoryId),
  });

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

/** Listings an unmatched line could be; fetched only once the user opens the line's picker. */
export const useReceiptLineSuggestionsQuery = (receiptId: string, lineId: string, enabled: boolean) =>
  useQuery({
    queryKey: [...RECEIPTS_QUERY_KEY, receiptId, 'lines', lineId, 'suggestions'],
    queryFn: () => receiptsService.getReceiptLineSuggestions(receiptId, lineId),
    enabled,
  });

/** The user's pick for a line (unmatched, or changed): refreshes the receipts, the spending it counts in and My products. */
export const useMatchReceiptLineMutation = (receiptId: string) => {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ lineId, silverProductId }: { lineId: string; silverProductId: string }) =>
      receiptsService.matchReceiptLine(receiptId, lineId, { silverProductId }),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: RECEIPTS_QUERY_KEY });
      void queryClient.invalidateQueries({ queryKey: SPENDING_QUERY_KEY });
      void queryClient.invalidateQueries({ queryKey: ['watchlist'] });
    },
  });
};

export const useSaveReceiptMutation = () => {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: receiptsService.saveReceipt,
    onSuccess: () => {
      // Save follows the ticked products too
      void queryClient.invalidateQueries({ queryKey: ['watchlist'] });
      void queryClient.invalidateQueries({ queryKey: RECEIPTS_QUERY_KEY });
      void queryClient.invalidateQueries({ queryKey: SPENDING_QUERY_KEY });
    },
  });
};

export const useDeleteReceiptMutation = () => {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: receiptsService.deleteReceipt,
    onSuccess: (_data, receiptId) => {
      queryClient.removeQueries({ queryKey: [...RECEIPTS_QUERY_KEY, receiptId] });
      void queryClient.invalidateQueries({ queryKey: RECEIPTS_QUERY_KEY });
      void queryClient.invalidateQueries({ queryKey: SPENDING_QUERY_KEY });
    },
  });
};

/** a year of weekly basket prices: every saved receipt (Home's inflation, Spending's chart), or one */
export const useCostOverTimeQuery = (enabled: boolean, receiptId?: string) =>
  useQuery({
    queryKey: [...RECEIPTS_QUERY_KEY, 'cost', receiptId ?? 'all'],
    queryFn: () => receiptsService.getCostOverTime(receiptId),
    enabled,
    staleTime: 60 * 60 * 1000,
  });

/** "if you shopped only at…": Home's three chains and the My inflation screen */
export const useInflationByChainQuery = (enabled = true) =>
  useQuery({
    queryKey: [...RECEIPTS_QUERY_KEY, 'inflation-by-chain'],
    queryFn: receiptsService.getInflationByChain,
    enabled,
    staleTime: 60 * 60 * 1000,
  });
