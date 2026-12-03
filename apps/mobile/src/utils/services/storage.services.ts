import AsyncStorage from '@react-native-async-storage/async-storage';

/**
 * Plain app preferences (theme, language, the signed-out shopping list) in
 * AsyncStorage, the mobile counterpart of apps/web's LocalStorageService.
 * Secrets never go here: the access token is in SessionServices
 * (expo-secure-store). Reads and writes never throw: a broken store just
 * behaves as empty.
 */
export class StorageServices {
  static async get<T>(key: string): Promise<T | undefined> {
    try {
      const raw = await AsyncStorage.getItem(key);
      return raw === null ? undefined : (JSON.parse(raw) as T);
    } catch {
      return undefined;
    }
  }

  static async set<T>(key: string, value: T): Promise<void> {
    try {
      await AsyncStorage.setItem(key, JSON.stringify(value));
    } catch {
      // a full or unavailable store loses the preference, nothing else
    }
  }

  static async delete(key: string): Promise<void> {
    try {
      await AsyncStorage.removeItem(key);
    } catch {
      // see set()
    }
  }
}
