import type { TListReceiptsQueryInput, TMatchReceiptLineInput, TUploadReceiptInput } from '@smetka/validation';

import { apiClient } from '@/api/api-client';

export const uploadReceipt = (input: TUploadReceiptInput) => apiClient.uploadReceipt(input);

export const listReceipts = (params: TListReceiptsQueryInput) => apiClient.listReceipts(params);

export const getReceipt = (receiptId: string) => apiClient.getReceipt(receiptId);

export const getCostOverTime = (receiptId?: string) => apiClient.getCostOverTime({ receiptId });

export const getInflationByChain = () => apiClient.getInflationByChain();

export const getSpendingSummary = () => apiClient.getSpendingSummary();

export const deleteReceipt = (receiptId: string) => apiClient.deleteReceipt(receiptId);

/** a scan left without Save; never touches a saved receipt */
export const discardDraft = (receiptId: string) => apiClient.discardReceiptDraft(receiptId);

export const getLineSuggestions = (receiptId: string, lineId: string, q?: string) =>
  apiClient.getReceiptLineSuggestions(receiptId, lineId, q);

export const resolveLine = (receiptId: string, lineId: string) => apiClient.resolveReceiptLine(receiptId, lineId);

export const saveReceipt = ({ receiptId, notFollowed }: { receiptId: string; notFollowed: string[] }) =>
  apiClient.saveReceipt(receiptId, notFollowed);

export const matchLine = (receiptId: string, lineId: string, input: TMatchReceiptLineInput) =>
  apiClient.matchReceiptLine(receiptId, lineId, input);
