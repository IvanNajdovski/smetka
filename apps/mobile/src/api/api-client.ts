import { ApiClient } from '@smetka/api-client';
import Constants from 'expo-constants';
import { Platform } from 'react-native';

import { DEFAULT_API_BASE_URL } from '@/utils/constants/api-client.constants';
import { SessionServices } from '@/utils/services/session.services';

export const apiClient = new ApiClient({
  baseUrl: process.env.EXPO_PUBLIC_API_URL ?? DEFAULT_API_BASE_URL,
  // a weak signal can hang for minutes; what the phone kept shows meanwhile
  readTimeoutMs: 20_000,
  // Admin > Traffic tells the app from a script by this name (clientOf in
  // services/api), so keep the "SmetkaApp/" start
  userAgent: `SmetkaApp/${Constants.expoConfig?.version ?? '0'} (${Platform.OS === 'ios' ? 'iOS' : 'Android'} ${Platform.Version})`,
  // an expired access token is refreshed and the request retried; a refused
  // refresh clears the tokens, which signs the user out
  tokenStore: {
    getAccessToken: () => SessionServices.loadAccessToken(),
    getRefreshToken: () => SessionServices.loadRefreshToken(),
    setTokens: (tokens) => SessionServices.setTokens(tokens),
    clear: () => SessionServices.clear(),
  },
});
