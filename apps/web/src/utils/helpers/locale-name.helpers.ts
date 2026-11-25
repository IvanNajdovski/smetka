import type { TLocale } from '@/i18n/routing';

export interface ILocalNames {
  /** Macedonian: every row has one */
  mk: string;
  en?: string | null;
  sq?: string | null;
}

/** a data name in the page's language: Macedonian as is; English, else
 *  Macedonian; Albanian, else English, else Macedonian (LOCALE_FALLBACK in
 *  @smetka/shared-types). Albanian is written in Latin, so the English name
 *  reads better to an Albanian speaker than the Cyrillic one. */
export const localName = (locale: TLocale, names: ILocalNames): string => {
  if (locale === 'en') return names.en || names.mk;
  if (locale === 'sq') return names.sq || names.en || names.mk;
  return names.mk;
};
