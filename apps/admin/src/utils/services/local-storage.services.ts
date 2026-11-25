// every localStorage read/write goes through here: a no-op on the server,
// and safe where storage throws (private mode, blocked site data)
export class LocalStorageService {
  static get(key: string): string | undefined {
    if (typeof window === 'undefined') return undefined;
    try {
      return window.localStorage.getItem(key) ?? undefined;
    } catch {
      return undefined;
    }
  }

  static set(key: string, value: string): void {
    if (typeof window === 'undefined') return;
    try {
      window.localStorage.setItem(key, value);
    } catch {
      // storage full or blocked: the value just isn't remembered
    }
  }

  static delete(key: string): void {
    if (typeof window === 'undefined') return;
    try {
      window.localStorage.removeItem(key);
    } catch {
      // blocked storage holds nothing to delete
    }
  }
}
