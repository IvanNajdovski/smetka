import { useLocale } from 'next-intl';
import { useCallback } from 'react';

import type { TLocale } from '@/i18n/routing';
import { localName, type ILocalNames } from '@/utils/helpers/locale-name.helpers';

/** localName() bound to the page's locale */
export const useLocalName = () => {
  const locale = useLocale() as TLocale;
  return useCallback((names: ILocalNames) => localName(locale, names), [locale]);
};
