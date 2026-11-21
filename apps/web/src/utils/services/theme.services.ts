import { ThemeEnum } from '@/context/theme/Theme.context.types';
import { DARK_SCHEME_QUERY, DARK_THEME_CLASS, THEME_STORAGE_KEY } from '@/utils/constants/theme.constants';
import { LocalStorageService } from '@/utils/services/local-storage.services';

export class ThemeServices {
  /** the operating system's / browser's preference; light on the server */
  static getSystemTheme(): ThemeEnum {
    if (typeof window === 'undefined') return ThemeEnum.Light;
    return window.matchMedia(DARK_SCHEME_QUERY).matches ? ThemeEnum.Dark : ThemeEnum.Light;
  }

  /** the visitor's saved choice, if they made one */
  static getStoredTheme(): ThemeEnum | undefined {
    const stored = LocalStorageService.get(THEME_STORAGE_KEY);
    return stored === ThemeEnum.Dark || stored === ThemeEnum.Light ? stored : undefined;
  }

  static setStoredTheme(theme: ThemeEnum): void {
    LocalStorageService.set(THEME_STORAGE_KEY, theme);
  }

  static clearStoredTheme(): void {
    LocalStorageService.delete(THEME_STORAGE_KEY);
  }

  static applyTheme(theme: ThemeEnum): void {
    document.documentElement.classList.toggle(DARK_THEME_CLASS, theme === ThemeEnum.Dark);
  }

  /** follows the system preference; returns the unsubscribe */
  static subscribeToSystemTheme(onChange: (theme: ThemeEnum) => void): () => void {
    const query = window.matchMedia(DARK_SCHEME_QUERY);
    const listener = (event: MediaQueryListEvent) => onChange(event.matches ? ThemeEnum.Dark : ThemeEnum.Light);
    query.addEventListener('change', listener);
    return () => query.removeEventListener('change', listener);
  }
}
