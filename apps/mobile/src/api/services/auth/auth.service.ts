import type { TLoginInput, TRegisterInput } from '@smetka/validation';

import { apiClient } from '@/api/api-client';

// the caller stores the pair through useAuth().setSession
export const login = (input: TLoginInput) => apiClient.login(input);

// the backend's register doesn't return tokens, so sign straight in after
export const register = async (input: TRegisterInput) => {
  await apiClient.register(input);
  return login({ email: input.email, password: input.password });
};

export const getMe = () => apiClient.getMe();
