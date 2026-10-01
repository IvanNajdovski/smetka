import { ApiClient } from '@smetka/api-client';

import { DEFAULT_API_BASE_URL } from '@/utils/constants/api-client.constants';
import { SessionServices } from '@/utils/services/session.services';

export const apiClient = new ApiClient({
  baseUrl: process.env.EXPO_PUBLIC_API_URL ?? DEFAULT_API_BASE_URL,
  getAuthToken: () => SessionServices.loadAccessToken(),
});
