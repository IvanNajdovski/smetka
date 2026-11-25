import type { TLoginInput, TRegisterInput } from '@smetka/validation';

import { apiClient } from '@/api/api-client';
import { SessionServices } from '@/utils/services/session.services';

export const login = async (input: TLoginInput) => {
  const { accessToken } = await apiClient.login(input);
  SessionServices.setAccessToken(accessToken);
  return accessToken;
};

// register returns the public user, not a token — log in right after so the
// caller gets the same access token a normal login would
export const register = async (input: TRegisterInput) => {
  await apiClient.register(input);
  return login({ email: input.email, password: input.password });
};

export const getMe = () => apiClient.getMe();
