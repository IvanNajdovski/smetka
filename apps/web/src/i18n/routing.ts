import { defineRouting } from 'next-intl/routing';

// Macedonian is the default and has no prefix (/, /products/1); English and
// Albanian live under /en and /sq. No locale cookie and no Accept-Language
// redirect: release 1 sets no cookies, and the URL alone decides the
// language, so a chosen language never fights a browser setting.
export const routing = defineRouting({
  locales: ['mk', 'en', 'sq'],
  defaultLocale: 'mk',
  localePrefix: 'as-needed',
  localeCookie: false,
  localeDetection: false,
});

export type TLocale = (typeof routing.locales)[number];
