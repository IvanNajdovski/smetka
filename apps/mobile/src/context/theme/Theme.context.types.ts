import type { ReactNode } from 'react';

export enum ThemeEnum {
  Light = 'light',
  Dark = 'dark',
}

export interface IThemeContextValue {
  /** the theme on screen now: the saved choice, else the system's */
  theme: ThemeEnum;
  /** true once the user picked a theme; until then it follows the system */
  isUserChoice: boolean;
  setTheme: (theme: ThemeEnum) => void;
  /** forget the choice and follow the system again */
  resetTheme: () => void;
}

export interface IThemeProviderProps {
  children: ReactNode;
}
