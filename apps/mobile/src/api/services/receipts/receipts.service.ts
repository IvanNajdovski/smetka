import type { TListReceiptsQueryInput, TMatchReceiptLineInput, TUploadReceiptInput } from '@smetka/validation';

import { apiClient } from '@/api/api-client';

export const uploadReceipt = (input: TUploadReceiptInput) => apiClient.uploadReceipt(input);

export const listReceipts = (params: TListReceiptsQueryInput) => apiClient.listReceipts(params);

export const getReceipt = (receiptId: string) => apiClient.getReceipt(receiptId);

export const getSpendingSummary = () => apiClient.getSpendingSummary();

export const getSpendingBreakdown = (month: string, days?: number) => apiClient.getSpendingBreakdown(month, days);

export const getSpendingItems = (month: string, categoryId?: string) => apiClient.getSpendingItems({ month, categoryId });

export const getReceiptLineSuggestions = (receiptId: string, lineId: string) =>
  apiClient.getReceiptLineSuggestions(receiptId, lineId);

export const matchReceiptLine = (receiptId: string, lineId: string, input: TMatchReceiptLineInput) =>
  apiClient.matchReceiptLine(receiptId, lineId, input);

/** matches one line of a draft (apps/web's scan does them one by one to show progress) */
export const resolveReceiptLine = (receiptId: string, lineId: string) => apiClient.resolveReceiptLine(receiptId, lineId);

/** keeps a draft: it counts in spending from now on */
export const saveReceipt = ({ receiptId, notFollowed }: { receiptId: string; notFollowed: string[] }) =>
  apiClient.saveReceipt(receiptId, notFollowed);

/** a wrong scan */
export const deleteReceipt = (receiptId: string) => apiClient.deleteReceipt(receiptId);

/** a scan left without Save; never touches a saved receipt */
export const discardDraft = (receiptId: string) => apiClient.discardReceiptDraft(receiptId);

/** one receipt's basket, or every saved receipt's, priced week by week */
export const getCostOverTime = (receiptId?: string) => apiClient.getCostOverTime({ receiptId });

/** the same basket bought at one chain only, chain by chain */
export const getInflationByChain = () => apiClient.getInflationByChain();
