'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';

import { ThemeServices } from '@/utils/services/theme.services';

import { ThemeContext } from './Theme.context';
import { ThemeEnum } from './Theme.context.types';
import type { IThemeProviderProps } from './Theme.context.types';

// the system's color scheme first; a choice made with the header toggle is
// saved in localStorage and wins from then on. While there's no saved
// choice, a system change (e.g. the OS switching to dark at night) follows.
export const ThemeProvider = ({ children }: IThemeProviderProps) => {
  const [storedTheme, setStoredThemeState] = useState<ThemeEnum | undefined>(ThemeServices.getStoredTheme);
  const [systemTheme, setSystemTheme] = useState<ThemeEnum>(ThemeServices.getSystemTheme);

  const theme = storedTheme ?? systemTheme;

  const setTheme = useCallback((next: ThemeEnum) => {
    ThemeServices.setStoredTheme(next);
    setStoredThemeState(next);
  }, []);
  const toggleTheme = useCallback(
    () => setTheme(theme === ThemeEnum.Dark ? ThemeEnum.Light : ThemeEnum.Dark),
    [setTheme, theme],
  );
  const resetTheme = useCallback(() => {
    ThemeServices.clearStoredTheme();
    setStoredThemeState(undefined);
  }, []);

  const value = useMemo(
    () => ({ theme, isUserChoice: storedTheme !== undefined, setTheme, toggleTheme, resetTheme }),
    [theme, storedTheme, setTheme, toggleTheme, resetTheme],
  );

  useEffect(() => ThemeServices.subscribeToSystemTheme(setSystemTheme), []);

  useEffect(() => {
    ThemeServices.applyTheme(theme);
  }, [theme]);

  return <ThemeContext.Provider value={value}>{children}</ThemeContext.Provider>;
};
