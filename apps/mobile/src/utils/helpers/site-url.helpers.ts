export enum LegalPageEnum {
  Privacy = 'privacy',
  Terms = 'terms',
}

const SITE_URL = (process.env.EXPO_PUBLIC_WEB_URL ?? 'https://smetka.mk').replace(/\/$/, '');

/** a legal page on the site; Macedonian has no language prefix there */
export const legalUrl = (page: LegalPageEnum, locale: string): string =>
  `${SITE_URL}${locale === 'mk' ? '' : `/${locale}`}/${page}`;
