import type { TLoginInput, TRegisterInput } from '@smetka/validation';

import { apiClient } from '@/api/api-client';

export const login = async (input: TLoginInput) => {
  const { accessToken } = await apiClient.login(input);
  return accessToken;
};

// the backend's register doesn't return a token, so sign straight in after
export const register = async (input: TRegisterInput) => {
  await apiClient.register(input);
  return login({ email: input.email, password: input.password });
};

export const getMe = () => apiClient.getMe();
