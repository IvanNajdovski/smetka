import type { ReactNode } from 'react';

export enum ThemeEnum {
  Light = 'light',
  Dark = 'dark',
}

export interface IThemeContextValue {
  theme: ThemeEnum;
  /** true once the visitor picked a theme; until then it follows the system */
  isUserChoice: boolean;
  setTheme: (theme: ThemeEnum) => void;
  toggleTheme: () => void;
  /** forget the choice and follow the system again */
  resetTheme: () => void;
}

export interface IThemeProviderProps {
  children: ReactNode;
}
