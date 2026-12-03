import type { LocaleEnum } from '@smetka/shared-types';
import type { ReactNode } from 'react';

/** the languages the app is written in (LocaleEnum also has data-only `rs`) */
export type TAppLocale = LocaleEnum.Mk | LocaleEnum.En | LocaleEnum.Sq;

export interface ILocaleContextValue {
  locale: TAppLocale;
  setLocale: (locale: TAppLocale) => void;
}

export interface ILocaleProviderProps {
  children: ReactNode;
}
