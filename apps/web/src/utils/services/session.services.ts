import { ACCESS_TOKEN_STORAGE_KEY } from '@/utils/constants/session.constants';

export class SessionServices {
  static getAccessToken(): string | undefined {
    if (typeof window === 'undefined') return undefined;
    return window.localStorage.getItem(ACCESS_TOKEN_STORAGE_KEY) ?? undefined;
  }

  static setAccessToken(token: string): void {
    window.localStorage.setItem(ACCESS_TOKEN_STORAGE_KEY, token);
  }

  static clearAccessToken(): void {
    window.localStorage.removeItem(ACCESS_TOKEN_STORAGE_KEY);
  }
}
