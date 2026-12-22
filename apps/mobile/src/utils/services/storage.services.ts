import AsyncStorage from '@react-native-async-storage/async-storage';

/** the ends of the keys of accounts deleted since the app started */
const closed = new Set<string>();
const isClosed = (key: string) => [...closed].some((end) => key.endsWith(end));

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

  /** false when it couldn't be written (a full or unavailable store): a
   *  preference is just lost, a move must keep its old copy */
  static async set<T>(key: string, value: T): Promise<boolean> {
    if (isClosed(key)) return true;
    try {
      await AsyncStorage.setItem(key, JSON.stringify(value));
      return true;
    } catch {
      return false;
    }
  }

  /** a deleted account: everything kept under its id goes (keys that end with
   *  it), and what the sign-out would still write there is left out */
  static async closeAccount(userId: string): Promise<void> {
    closed.add(`.${userId}`);
    const keys = await AsyncStorage.getAllKeys().catch(() => []);
    await Promise.all(keys.filter(isClosed).map((key) => StorageServices.delete(key)));
  }

  /** false when it couldn't be removed */
  static async delete(key: string): Promise<boolean> {
    try {
      await AsyncStorage.removeItem(key);
      return true;
    } catch {
      return false;
    }
  }
}
