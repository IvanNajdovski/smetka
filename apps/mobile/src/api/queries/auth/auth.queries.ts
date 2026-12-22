import { useMutation, useQuery } from '@tanstack/react-query';

import * as authService from '@/api/services/auth/auth.service';

export const ME_QUERY_KEY = ['me'];

export const useLoginMutation = () => useMutation({ mutationFn: authService.login });

export const useRegisterMutation = () => useMutation({ mutationFn: authService.register });

export const useDeleteAccountMutation = () => useMutation({ mutationFn: authService.deleteAccount });

export const useMeQuery = (enabled: boolean) =>
  useQuery({ queryKey: ME_QUERY_KEY, queryFn: authService.getMe, enabled, retry: false });
