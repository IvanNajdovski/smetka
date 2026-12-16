import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';

import * as authService from '@/api/services/auth/auth.service';
import { AnalyticsEventEnum } from '@/utils/constants/analytics.constants';
import { AnalyticsServices } from '@/utils/services/analytics.services';

const ME_QUERY_KEY = ['me'];

export const useLoginMutation = () =>
  useMutation({ mutationFn: authService.login, onSuccess: () => AnalyticsServices.track(AnalyticsEventEnum.Login) });

export const useRegisterMutation = () =>
  useMutation({ mutationFn: authService.register, onSuccess: () => AnalyticsServices.track(AnalyticsEventEnum.Signup) });

export const useMeQuery = (enabled: boolean) =>
  useQuery({ queryKey: ME_QUERY_KEY, queryFn: authService.getMe, enabled });

export const useForgotPasswordMutation = () => useMutation({ mutationFn: authService.forgotPassword });

export const useResetPasswordMutation = () => useMutation({ mutationFn: authService.resetPassword });

export const useVerifyEmailMutation = () => {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: authService.verifyEmail,
    onSuccess: () => {
      AnalyticsServices.track(AnalyticsEventEnum.EmailConfirmed);
      return queryClient.invalidateQueries({ queryKey: ME_QUERY_KEY });
    },
  });
};

export const useResendVerificationMutation = () => useMutation({ mutationFn: authService.resendVerification });

export const useChangePasswordMutation = () => useMutation({ mutationFn: authService.changePassword });

export const useChangeEmailMutation = () => useMutation({ mutationFn: authService.changeEmail });

export const useDeleteAccountMutation = () => useMutation({ mutationFn: authService.deleteAccount });

export const useDownloadAccountDataMutation = () => useMutation({ mutationFn: authService.downloadAccountData });
