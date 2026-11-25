'use client';

import { MoonIcon, SunIcon } from '@heroicons/react/20/solid';
import { useSyncExternalStore } from 'react';

import { ThemeEnum } from '@/context/theme/Theme.context.types';
import { useTheme } from '@/context/theme/useTheme.hook';

const subscribeNoop = () => () => {};

// light/dark switch for the header. The server can't know the theme, so the
// icon is decided on the client only (no hydration mismatch, no
// setState-in-effect): the server and first paint show the moon.
export const ThemeToggleButton = () => {
  const { theme, toggleTheme } = useTheme();
  const isClient = useSyncExternalStore(subscribeNoop, () => true, () => false);

  const isDark = isClient && theme === ThemeEnum.Dark;

  return (
    <button
      type="button"
      onClick={toggleTheme}
      aria-label={isDark ? 'Switch to light theme' : 'Switch to dark theme'}
      title={isDark ? 'Light theme' : 'Dark theme'}
      className="rounded-control p-2 text-slate transition-colors hover:bg-ink-2/5 hover:text-ink-2 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-teal"
    >
      {isDark ? <SunIcon className="h-5 w-5" aria-hidden /> : <MoonIcon className="h-5 w-5" aria-hidden />}
    </button>
  );
};
