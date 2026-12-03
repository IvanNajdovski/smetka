import { useColorScheme } from 'nativewind';
import { useCallback, useEffect, useState } from 'react';

import { THEME_STORAGE_KEY } from '@/utils/constants/storage.constants';
import { StorageServices } from '@/utils/services/storage.services';

import { ThemeContext } from './Theme.context';
import { ThemeEnum, type IThemeContextValue, type IThemeProviderProps } from './Theme.context.types';

// Same contract as apps/web's ThemeProvider: the system theme first, a saved
// choice wins from then on. NativeWind's colorScheme is the one mechanism
// that flips the classes and global.css's variables (theming.md); this
// context only remembers the choice.
export const ThemeProvider = ({ children }: IThemeProviderProps) => {
  const { colorScheme, setColorScheme } = useColorScheme();

  const [isUserChoice, setIsUserChoice] = useState(false);

  const theme = colorScheme === 'dark' ? ThemeEnum.Dark : ThemeEnum.Light;

  const setTheme = useCallback(
    (next: ThemeEnum) => {
      setColorScheme(next);
      setIsUserChoice(true);
      void StorageServices.set(THEME_STORAGE_KEY, next);
    },
    [setColorScheme],
  );

  const resetTheme = useCallback(() => {
    setColorScheme('system');
    setIsUserChoice(false);
    void StorageServices.delete(THEME_STORAGE_KEY);
  }, [setColorScheme]);

  useEffect(() => {
    void StorageServices.get<ThemeEnum>(THEME_STORAGE_KEY).then((saved) => {
      if (saved === ThemeEnum.Light || saved === ThemeEnum.Dark) {
        setColorScheme(saved);
        setIsUserChoice(true);
      }
    });
  }, [setColorScheme]);

  const value: IThemeContextValue = { theme, isUserChoice, setTheme, resetTheme };

  return <ThemeContext.Provider value={value}>{children}</ThemeContext.Provider>;
};
