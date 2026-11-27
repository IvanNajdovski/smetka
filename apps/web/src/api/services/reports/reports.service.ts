import type { TCreateBrandReportInput, TCreateChainRequestInput, TCreateProductReportInput } from '@smetka/validation';

import { apiClient } from '@/api/api-client';

export const reportProduct = (input: TCreateProductReportInput) => apiClient.reportProduct(input);

export const reportBrand = (input: TCreateBrandReportInput) => apiClient.reportBrand(input);

export const requestChain = (input: TCreateChainRequestInput) => apiClient.requestChain(input);
