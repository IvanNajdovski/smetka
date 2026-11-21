import { ACCESS_TOKEN_STORAGE_KEY } from '@/utils/constants/session.constants';
import { LocalStorageService } from '@/utils/services/local-storage.services';

export class SessionServices {
  static getAccessToken(): string | undefined {
    return LocalStorageService.get(ACCESS_TOKEN_STORAGE_KEY);
  }

  static setAccessToken(token: string): void {
    LocalStorageService.set(ACCESS_TOKEN_STORAGE_KEY, token);
  }

  static clearAccessToken(): void {
    LocalStorageService.delete(ACCESS_TOKEN_STORAGE_KEY);
  }
}
