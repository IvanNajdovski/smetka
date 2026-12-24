import { LocaleEnum } from '@smetka/shared-types';

import type { TAppLocale } from '@/context/locale/Locale.context.types';

/** each language named in itself, as on the site's language switcher */
export const LANGUAGE_NAMES: Record<TAppLocale, string> = {
  [LocaleEnum.Mk]: 'Македонски',
  [LocaleEnum.En]: 'English',
  [LocaleEnum.Sq]: 'Shqip',
};
