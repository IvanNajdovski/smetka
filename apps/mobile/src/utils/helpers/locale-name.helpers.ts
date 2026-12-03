export interface ILocalNames {
  /** Macedonian: every row has one */
  mk: string;
  en?: string | null;
  sq?: string | null;
}

/** a data name in the app's language, as apps/web's localName: Macedonian
 *  as is; English, else Macedonian; Albanian, else English, else Macedonian
 *  (Albanian is Latin-script, so English reads better than Cyrillic). */
export const localName = (locale: string, names: ILocalNames): string => {
  if (locale === 'en') return names.en || names.mk;
  if (locale === 'sq') return names.sq || names.en || names.mk;
  return names.mk;
};
