import { LocaleEnum } from '@smetka/shared-types';

import en from '../../../messages/en.json';
import mk from '../../../messages/mk.json';
import sq from '../../../messages/sq.json';

import type { TAppLocale } from './Locale.context.types';

/** Macedonian first, like the site; the user can switch in Me > Settings */
export const DEFAULT_LOCALE: TAppLocale = LocaleEnum.Mk;

export const APP_LOCALES: TAppLocale[] = [LocaleEnum.Mk, LocaleEnum.En, LocaleEnum.Sq];

export const MESSAGES_BY_LOCALE: Record<TAppLocale, typeof en> = { mk, en, sq };

/** every date in the app is a day in North Macedonia */
export const APP_TIME_ZONE = 'Europe/Skopje';
