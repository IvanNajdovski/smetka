import type en from '../messages/en.json';

import type { TAppLocale } from './context/locale/Locale.context.types';

// typed message keys (like apps/web's global.d.ts): a key missing from
// en.json fails the typecheck; add every key to all three files
declare module 'use-intl' {
  interface AppConfig {
    Locale: TAppLocale;
    Messages: typeof en;
  }
}
