import type { IAuthTokens } from '@smetka/shared-types';

import { ACCESS_TOKEN_STORAGE_KEY, REFRESH_TOKEN_STORAGE_KEY } from '@/utils/constants/session.constants';
import { LocalStorageService } from '@/utils/services/local-storage.services';

const listeners = new Set<() => void>();
const notify = () => listeners.forEach((listener) => listener());

// The access token (15 minutes) and the refresh token that buys the next one
// (ApiClient does that on a 401). Both in localStorage, shared by every tab;
// a change in another tab reaches this one through the "storage" event.
export class SessionServices {
  static getAccessToken(): string | undefined {
    return LocalStorageService.get(ACCESS_TOKEN_STORAGE_KEY);
  }

  static getRefreshToken(): string | undefined {
    return LocalStorageService.get(REFRESH_TOKEN_STORAGE_KEY);
  }

  static setTokens(tokens: IAuthTokens): void {
    LocalStorageService.set(ACCESS_TOKEN_STORAGE_KEY, tokens.accessToken);
    LocalStorageService.set(REFRESH_TOKEN_STORAGE_KEY, tokens.refreshToken);
    notify();
  }

  static clear(): void {
    if (typeof navigator !== "undefined" && "serviceWorker" in navigator) {
      void navigator.serviceWorker.getRegistration("/").then(async reg => {
        if (reg?.active?.scriptURL.endsWith("/notifications-sw.js")) await (await reg.pushManager.getSubscription())?.unsubscribe();
      }).catch(() => undefined);
    }
    LocalStorageService.delete(ACCESS_TOKEN_STORAGE_KEY);
    LocalStorageService.delete(REFRESH_TOKEN_STORAGE_KEY);
    notify();
  }

  /** called when the tokens change, in this tab or another */
  static subscribe(listener: () => void): () => void {
    listeners.add(listener);
    const onStorage = (event: StorageEvent) => {
      if (event.key === null || event.key === ACCESS_TOKEN_STORAGE_KEY || event.key === REFRESH_TOKEN_STORAGE_KEY) listener();
    };
    window.addEventListener('storage', onStorage);
    return () => {
      listeners.delete(listener);
      window.removeEventListener('storage', onStorage);
    };
  }
}
