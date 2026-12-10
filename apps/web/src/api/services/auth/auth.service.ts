import type {
  TChangeEmailInput,
  TChangePasswordInput,
  TDeleteAccountInput,
  TForgotPasswordInput,
  TLoginInput,
  TRegisterInput,
  TResendVerificationInput,
  TResetPasswordInput,
  TVerifyEmailInput,
} from '@smetka/validation';

import { apiClient } from '@/api/api-client';

// the caller stores the pair through useAuth().setSession
export const login = (input: TLoginInput) => apiClient.login(input);

// register returns the public user, not tokens — log in right after so the
// caller gets the same pair a normal login would
export const register = async (input: TRegisterInput) => {
  await apiClient.register(input);
  return login({ email: input.email, password: input.password });
};

export const getMe = () => apiClient.getMe();

export const forgotPassword = (input: TForgotPasswordInput) => apiClient.forgotPassword(input);
export const resetPassword = (input: TResetPasswordInput) => apiClient.resetPassword(input);
export const verifyEmail = (input: TVerifyEmailInput) => apiClient.verifyEmail(input);
export const resendVerification = (input: TResendVerificationInput) => apiClient.resendVerification(input);

// every device is signed out; the caller stores this one's new pair
export const changePassword = (input: TChangePasswordInput) => apiClient.changePassword(input);

export const changeEmail = (input: TChangeEmailInput) => apiClient.changeEmail(input);

export const deleteAccount = (input: TDeleteAccountInput) => apiClient.deleteAccount(input);

/** "Download my data": the account's rows as a JSON file */
export const downloadAccountData = async () => {
  const data = await apiClient.exportAccount();
  const url = URL.createObjectURL(new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' }));
  const a = document.createElement('a');
  a.href = url;
  a.download = `smetka-${data.exportedAt.slice(0, 10)}.json`;
  a.click();
  URL.revokeObjectURL(url);
};
