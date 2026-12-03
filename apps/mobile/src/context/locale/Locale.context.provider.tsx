import { useCallback, useEffect, useState } from 'react';
import { IntlProvider } from 'use-intl';

import { LOCALE_STORAGE_KEY } from '@/utils/constants/storage.constants';
import { StorageServices } from '@/utils/services/storage.services';

import { LocaleContext } from './Locale.context';
import { APP_LOCALES, APP_TIME_ZONE, DEFAULT_LOCALE, MESSAGES_BY_LOCALE } from './Locale.context.constants';
import type { ILocaleProviderProps, TAppLocale } from './Locale.context.types';

// The site lets the URL pick the language; the app remembers the user's
// pick on the phone. Nothing renders until the saved pick is read (one
// AsyncStorage read), so the first screen never flashes in the wrong
// language. Messages are use-intl's, the engine under the site's next-intl.
export const LocaleProvider = ({ children }: ILocaleProviderProps) => {
  const [locale, setLocaleState] = useState<TAppLocale>(DEFAULT_LOCALE);
  const [isHydrated, setIsHydrated] = useState(false);

  const setLocale = useCallback((next: TAppLocale) => {
    setLocaleState(next);
    void StorageServices.set(LOCALE_STORAGE_KEY, next);
  }, []);

  useEffect(() => {
    void StorageServices.get<TAppLocale>(LOCALE_STORAGE_KEY)
      .then((saved) => {
        if (saved && APP_LOCALES.includes(saved)) setLocaleState(saved);
      })
      .finally(() => setIsHydrated(true));
  }, []);

  if (!isHydrated) return null;

  return (
    <LocaleContext.Provider value={{ locale, setLocale }}>
      <IntlProvider locale={locale} messages={MESSAGES_BY_LOCALE[locale]} timeZone={APP_TIME_ZONE}>
        {children}
      </IntlProvider>
    </LocaleContext.Provider>
  );
};
