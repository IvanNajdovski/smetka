'use client';

import { MoonIcon, SunIcon } from '@heroicons/react/16/solid';
import { useSyncExternalStore } from 'react';
import { useTranslations } from 'next-intl';

import { ThemeEnum } from '@/context/theme/Theme.context.types';
import { useTheme } from '@/context/theme/useTheme.hook';
import { AnalyticsServices } from '@/utils/services/analytics.services';
import { AnalyticsEventEnum } from '@/utils/constants/analytics.constants';


const subscribeNoop = () => () => {};

// light/dark switch for the header. The server can't know the theme, so the
// icon is decided on the client only (no hydration mismatch, no
// setState-in-effect): the server and first paint show the moon.
export const ThemeToggleButton = () => {
  const t = useTranslations('Header');
  const { theme, toggleTheme } = useTheme();
  const isClient = useSyncExternalStore(subscribeNoop, () => true, () => false);

  const isDark = isClient && theme === ThemeEnum.Dark;

  return (
    <button
      type="button"
      onClick={() => {
        AnalyticsServices.track(AnalyticsEventEnum.Theme, { mode: theme === ThemeEnum.Dark ? 'light' : 'dark' });
        toggleTheme();
      }}
      aria-label={isDark ? t('toLight') : t('toDark')}
      title={isDark ? t('light') : t('dark')}
      className="rounded-control p-2 text-slate transition-colors hover:bg-ink-2/5 hover:text-ink-2 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-teal"
    >
      {isDark ? <SunIcon className="size-3.5" aria-hidden /> : <MoonIcon className="size-3.5" aria-hidden />}
    </button>
  );
};
