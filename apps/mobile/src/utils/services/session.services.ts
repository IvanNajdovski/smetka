import * as SecureStore from 'expo-secure-store';

import type { IAuthTokens } from '@smetka/shared-types';

import { ACCESS_TOKEN_STORAGE_KEY, REFRESH_TOKEN_STORAGE_KEY } from '@/utils/constants/session.constants';

/**
 * The access token (15 minutes) and the refresh token that buys the next one
 * (ApiClient does that on a 401) live in the platform keystore (iOS Keychain
 * / Android Keystore via expo-secure-store), not AsyncStorage. Reads are
 * async, so both are cached in memory after the first load — ApiClient asks
 * on every request.
 */
let cached: { accessToken?: string; refreshToken?: string } = {};
let loading: Promise<void> | undefined;
let session = 0;
const listeners = new Set<() => void>();
const notify = () => listeners.forEach((listener) => listener());

const load = () => {
  loading ??= Promise.all([
    SecureStore.getItemAsync(ACCESS_TOKEN_STORAGE_KEY),
    SecureStore.getItemAsync(REFRESH_TOKEN_STORAGE_KEY),
  ]).then(([accessToken, refreshToken]) => {
    cached = { accessToken: accessToken ?? undefined, refreshToken: refreshToken ?? undefined };
  });
  return loading;
};

export class SessionServices {
  static async loadAccessToken(): Promise<string | undefined> {
    await load();
    return cached.accessToken;
  }

  static async loadRefreshToken(): Promise<string | undefined> {
    await load();
    return cached.refreshToken;
  }

  /** changes at each sign-in and sign-out, not on a refresh: work that waited
   *  compares it to know it's still for the same account */
  static currentSession(): number {
    return session;
  }

  /** someone signed in */
  static async start(tokens: IAuthTokens): Promise<void> {
    session += 1;
    await SessionServices.setTokens(tokens);
  }

  /** a new pair for the same session (a refresh) */
  static async setTokens(tokens: IAuthTokens): Promise<void> {
    loading = Promise.resolve();
    cached = { ...tokens };
    notify();
    await Promise.all([
      SecureStore.setItemAsync(ACCESS_TOKEN_STORAGE_KEY, tokens.accessToken),
      SecureStore.setItemAsync(REFRESH_TOKEN_STORAGE_KEY, tokens.refreshToken),
    ]);
  }

  static async clear(): Promise<void> {
    session += 1;
    loading = Promise.resolve();
    cached = {};
    notify();
    await Promise.all([
      SecureStore.deleteItemAsync(ACCESS_TOKEN_STORAGE_KEY),
      SecureStore.deleteItemAsync(REFRESH_TOKEN_STORAGE_KEY),
    ]);
  }

  /** called when the tokens change (sign-in, a refresh, sign-out) */
  static subscribe(listener: () => void): () => void {
    listeners.add(listener);
    return () => {
      listeners.delete(listener);
    };
  }
}
