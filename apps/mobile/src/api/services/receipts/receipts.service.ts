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
