import type { TListReceiptsQueryInput, TMatchReceiptLineInput, TUploadReceiptInput } from '@smetka/validation';

import { apiClient } from '@/api/api-client';

export const uploadReceipt = (input: TUploadReceiptInput) => apiClient.uploadReceipt(input);

export const listReceipts = (params: TListReceiptsQueryInput) => apiClient.listReceipts(params);

export const getReceipt = (receiptId: string) => apiClient.getReceipt(receiptId);

export const getSpendingSummary = () => apiClient.getSpendingSummary();

export const getReceiptLineSuggestions = (receiptId: string, lineId: string) =>
  apiClient.getReceiptLineSuggestions(receiptId, lineId);

export const matchReceiptLine = (receiptId: string, lineId: string, input: TMatchReceiptLineInput) =>
  apiClient.matchReceiptLine(receiptId, lineId, input);

/** matches one line of a draft (apps/web's scan does them one by one to show progress) */
export const resolveReceiptLine = (receiptId: string, lineId: string) => apiClient.resolveReceiptLine(receiptId, lineId);

/** keeps a draft: it counts in spending from now on */
export const saveReceipt = ({ receiptId, notFollowed }: { receiptId: string; notFollowed: string[] }) =>
  apiClient.saveReceipt(receiptId, notFollowed);

/** a wrong scan, or a draft the user left without saving */
export const deleteReceipt = (receiptId: string) => apiClient.deleteReceipt(receiptId);

/** one receipt's basket, or every saved receipt's, priced week by week */
export const getCostOverTime = (weeks: number, receiptId?: string) => apiClient.getCostOverTime({ weeks, receiptId });
