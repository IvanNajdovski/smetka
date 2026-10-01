import type { TListReceiptsQueryInput, TUploadReceiptInput } from '@smetka/validation';

import { apiClient } from '@/api/api-client';

export const uploadReceipt = (input: TUploadReceiptInput) => apiClient.uploadReceipt(input);

export const listReceipts = (params: TListReceiptsQueryInput) => apiClient.listReceipts(params);

export const getReceipt = (receiptId: string) => apiClient.getReceipt(receiptId);

export const getSpendingSummary = () => apiClient.getSpendingSummary();
