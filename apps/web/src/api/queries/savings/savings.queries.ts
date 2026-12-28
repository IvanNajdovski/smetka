import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type { TProductAlertRuleInput } from '@smetka/validation';

import * as savingsService from '@/api/services/savings/savings.service';
import { useAuth } from '@/context/auth/useAuth.hook';

const productAlertRulesKey = (userId: string | undefined) => ['savings', userId, 'rules'];

// every followed product's alert rule, and the chains to choose from
export const useProductAlertRulesQuery = () => {
  const { user } = useAuth();
  return useQuery({
    queryKey: productAlertRulesKey(user?.id),
    queryFn: savingsService.getProductAlertRules,
    staleTime: 60 * 1000,
    enabled: !!user,
  });
};

// a chain's open stores, for an alert at chosen stores
export const useAlertStoresQuery = (chainId: string, enabled: boolean) =>
  useQuery({
    queryKey: ['savings', 'stores', chainId],
    queryFn: () => savingsService.getAlertStores(chainId),
    enabled: enabled && !!chainId,
    staleTime: 5 * 60 * 1000,
  });

export const useUpdateProductAlertRuleMutation = (goldProductId: string) => {
  const { user } = useAuth();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (input: TProductAlertRuleInput) => savingsService.updateProductAlertRule(goldProductId, input),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: productAlertRulesKey(user?.id) }),
  });
};
