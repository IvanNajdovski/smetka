import type { TProductAlertRuleInput } from '@smetka/validation';

import { apiClient } from '@/api/api-client';

export const getProductAlertRules = () => apiClient.getProductAlertRules();

export const getAlertStores = (chainId: string) => apiClient.getAlertStores(chainId);

export const updateProductAlertRule = (goldProductId: string, input: TProductAlertRuleInput) =>
  apiClient.updateProductAlertRule(goldProductId, input);
