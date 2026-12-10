import type { TLoginInput, TRegisterInput } from '@smetka/validation';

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
