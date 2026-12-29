import { keepPreviousData, useInfiniteQuery, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type { IReceiptWithLines } from '@smetka/shared-types';

import * as receiptsService from '@/api/services/receipts/receipts.service';

export const RECEIPTS_PAGE_SIZE = 20;

const RECEIPTS_KEY = ['receipts'];
export const receiptKey = (id: string) => ['receipts', 'one', id];

// all receipts' products (or one receipt's) priced week by week
export const useCostOverTimeQuery = (enabled: boolean, receiptId?: string) =>
  useQuery({
    queryKey: [...RECEIPTS_KEY, 'cost', receiptId ?? 'all'],
    queryFn: () => receiptsService.getCostOverTime(receiptId),
    enabled,
    staleTime: 60 * 60 * 1000,
  });

// "if you shopped only at…": the same basket at every chain, now against months ago
export const useInflationByChainQuery = (enabled: boolean) =>
  useQuery({
    queryKey: [...RECEIPTS_KEY, 'cost', 'by-chain'],
    queryFn: receiptsService.getInflationByChain,
    enabled,
    staleTime: 60 * 60 * 1000,
  });

// spending by month, top products, and every receipt priced today
export const useSpendingQuery = (enabled: boolean) =>
  useQuery({
    queryKey: [...RECEIPTS_KEY, 'spending'],
    queryFn: receiptsService.getSpendingSummary,
    enabled,
  });

export interface IReceiptFilters {
  q?: string;
  chainId?: string;
}

// the user's receipts, newest first; "Load more" asks for the next page. A
// search or store keeps the last answer until its own comes
export const useReceiptsQuery = (enabled: boolean, { q, chainId }: IReceiptFilters = {}) =>
  useInfiniteQuery({
    queryKey: [...RECEIPTS_KEY, 'list', q ?? '', chainId ?? ''],
    placeholderData: keepPreviousData,
    queryFn: ({ pageParam }) => receiptsService.listReceipts({ offset: pageParam, limit: RECEIPTS_PAGE_SIZE, q, chainId }),
    initialPageParam: 0,
    getNextPageParam: (last) => (last.hasMore ? last.offset + last.items.length : undefined),
    enabled,
  });

export const useReceiptQuery = (receiptId: string | undefined, enabled = true) =>
  useQuery({
    queryKey: receiptKey(receiptId ?? ''),
    queryFn: () => receiptsService.getReceipt(receiptId as string),
    enabled: enabled && Boolean(receiptId),
  });

// an unmatched line's possible listings, loaded when the line is opened;
// with a search (`q`), the store's products matching it instead
export const useLineSuggestionsQuery = (receiptId: string, lineId: string, enabled: boolean, q?: string) =>
  useQuery({
    queryKey: ['receipts', 'suggestions', receiptId, lineId, q ?? ''],
    queryFn: () => receiptsService.getLineSuggestions(receiptId, lineId, q),
    enabled,
    staleTime: 5 * 60 * 1000,
    placeholderData: (previous) => previous,
  });

export const useUploadReceiptMutation = () => {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: receiptsService.uploadReceipt,
    onSuccess: () => queryClient.invalidateQueries({ queryKey: RECEIPTS_KEY }),
  });
};

// the user's pick: the line takes that product straight away in the cached
// receipt, then everything worked out from the match (today's prices, the
// spending, My products) is asked for again
export const useMatchLineMutation = (receiptId: string) => {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ lineId, silverProductId }: { lineId: string; silverProductId: string }) =>
      receiptsService.matchLine(receiptId, lineId, { silverProductId }),
    onSuccess: (line) => {
      queryClient.setQueryData<IReceiptWithLines>(receiptKey(receiptId), (receipt) => {
        if (!receipt) return receipt;
        const lines = receipt.lines.map((l) => (l.id === line.id ? line : l));
        return { ...receipt, lines, matchedCount: lines.filter((l) => l.goldProductId).length };
      });
      queryClient.invalidateQueries({ queryKey: receiptKey(receiptId) });
      queryClient.invalidateQueries({ queryKey: [...RECEIPTS_KEY, 'list'] });
      queryClient.invalidateQueries({ queryKey: [...RECEIPTS_KEY, 'spending'] });
      queryClient.invalidateQueries({ queryKey: [...RECEIPTS_KEY, 'cost'] });
      queryClient.invalidateQueries({ queryKey: ['watchlist'] });
    },
  });
};

// a scanned draft stored: it joins the receipts list and the spending
export const useSaveReceiptMutation = () => {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: receiptsService.saveReceipt,
    onSuccess: (_receipt, { receiptId }) => {
      // Save follows the ticked products too
      queryClient.invalidateQueries({ queryKey: ['watchlist'] });
      queryClient.invalidateQueries({ queryKey: receiptKey(receiptId) });
      queryClient.invalidateQueries({ queryKey: [...RECEIPTS_KEY, 'list'] });
      queryClient.invalidateQueries({ queryKey: [...RECEIPTS_KEY, 'spending'] });
      queryClient.invalidateQueries({ queryKey: [...RECEIPTS_KEY, 'cost'] });
    },
  });
};

export const useDeleteReceiptMutation = () => {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: receiptsService.deleteReceipt,
    onSuccess: (_data, receiptId) => {
      queryClient.removeQueries({ queryKey: receiptKey(receiptId) });
      queryClient.invalidateQueries({ queryKey: [...RECEIPTS_KEY, 'list'] });
      queryClient.invalidateQueries({ queryKey: [...RECEIPTS_KEY, 'spending'] });
      queryClient.invalidateQueries({ queryKey: [...RECEIPTS_KEY, 'cost'] });
    },
  });
};
