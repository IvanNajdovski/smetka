import * as SecureStore from 'expo-secure-store';

import { ACCESS_TOKEN_STORAGE_KEY } from '@/utils/constants/session.constants';

/**
 * The access token lives in the platform keystore (iOS Keychain / Android
 * Keystore via expo-secure-store), not AsyncStorage. Reads are async, so the
 * value is cached in memory after the first load — ApiClient asks for it on
 * every request.
 */
let cachedAccessToken: string | undefined;
let hasLoaded = false;

export class SessionServices {
  static async loadAccessToken(): Promise<string | undefined> {
    if (!hasLoaded) {
      cachedAccessToken = (await SecureStore.getItemAsync(ACCESS_TOKEN_STORAGE_KEY)) ?? undefined;
      hasLoaded = true;
    }
    return cachedAccessToken;
  }

  static async setAccessToken(token: string): Promise<void> {
    cachedAccessToken = token;
    hasLoaded = true;
    await SecureStore.setItemAsync(ACCESS_TOKEN_STORAGE_KEY, token);
  }

  static async clearAccessToken(): Promise<void> {
    cachedAccessToken = undefined;
    hasLoaded = true;
    await SecureStore.deleteItemAsync(ACCESS_TOKEN_STORAGE_KEY);
  }
}
