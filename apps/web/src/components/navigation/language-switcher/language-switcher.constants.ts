import type { TLocale } from '@/i18n/routing';

// each language named in itself, so a reader finds theirs whatever page they're on
export const LANGUAGE_OPTIONS: { locale: TLocale; short: string; name: string }[] = [
  { locale: 'mk', short: 'МК', name: 'Македонски' },
  { locale: 'sq', short: 'SQ', name: 'Shqip' },
  { locale: 'en', short: 'EN', name: 'English' },
];
