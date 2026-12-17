import type { TProductAlertRuleInput } from '@smetka/validation';

import { apiClient } from '@/api/api-client';

export const getProductAlertRules = () => apiClient.getProductAlertRules();

export const getAlertStores = (chainId: string) => apiClient.getAlertStores(chainId);

export const updateProductAlertRule = (goldProductId: string, input: TProductAlertRuleInput) =>
  apiClient.updateProductAlertRule(goldProductId, input);

export const getWeeklySavings = (listId: string) => apiClient.getWeeklySavings(listId);

export const setWeeklySavings = (listId: string, weekly: boolean) => apiClient.setWeeklySavings(listId, weekly);
