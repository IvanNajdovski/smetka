import type { TLoginInput } from '@smetka/validation';

import { apiClient } from '@/api/api-client';
import { SessionServices } from '@/utils/services/session.services';

export const login = async (input: TLoginInput) => {
  const { accessToken } = await apiClient.login(input);
  SessionServices.setAccessToken(accessToken);
  return accessToken;
};

export const getMe = () => apiClient.getMe();
