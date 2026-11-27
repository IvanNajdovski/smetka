/** A language the public site shows data in. Macedonian is the base: brand
 *  canonical names are Macedonian and every row has one. */
export enum LocaleEnum {
  Mk = 'mk',
  En = 'en',
  Sq = 'sq',
  /** Serbian (data only for now: names from Serbian and Montenegrin sources) */
  Rs = 'rs',
}

/** Display order when a locale has no value: the asked locale, then English,
 *  then Macedonian (every entity has a Macedonian name). */
export const LOCALE_FALLBACK: Record<LocaleEnum, LocaleEnum[]> = {
  [LocaleEnum.Mk]: [LocaleEnum.Mk, LocaleEnum.En],
  [LocaleEnum.En]: [LocaleEnum.En, LocaleEnum.Mk],
  [LocaleEnum.Sq]: [LocaleEnum.Sq, LocaleEnum.En, LocaleEnum.Mk],
  // a Serbian reader understands Macedonian better than English
  [LocaleEnum.Rs]: [LocaleEnum.Rs, LocaleEnum.Mk, LocaleEnum.En],
};

/** One row of brand_translations / manufacturer_translations /
 *  chain_translations: a locale's display name and description. A null field
 *  falls back per LOCALE_FALLBACK; it never means "empty". */
export interface IEntityTranslation {
  locale: LocaleEnum;
  name: string | null;
  description: string | null;
}
