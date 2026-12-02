import type { TLocale } from '@/i18n/routing';

// by hand, not Intl: Node's locale data differs from the browser's, and a
// server-rendered page must print the same text on both
const MONTHS: Record<TLocale, string[]> = {
  en: ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'],
  mk: ['јан', 'фев', 'мар', 'апр', 'мај', 'јун', 'јул', 'авг', 'сеп', 'окт', 'ное', 'дек'],
  sq: ['jan', 'shk', 'mar', 'pri', 'maj', 'qer', 'korr', 'gush', 'sht', 'tet', 'nën', 'dhj'],
};

/** "19 Nov 2026" / "19 ное 2026" / "19 nën 2026" */
export const formatDay = (iso: string, locale: string): string => {
  const [year, month, day] = iso.split('-').map(Number);
  const months = MONTHS[(locale in MONTHS ? locale : 'mk') as TLocale];
  return `${day} ${months[month - 1]} ${year}`;
};

/** "2 Dec" / "2 дек" / "2 dhj" (no year) */
export const formatShortDay = (iso: string, locale: string): string => {
  const [, month, day] = iso.slice(0, 10).split('-').map(Number);
  const months = MONTHS[(locale in MONTHS ? locale : 'mk') as TLocale];
  return `${day} ${months[month - 1]}`;
};

/** "Dec" / "дек" / "dhj" */
export const formatShortMonth = (iso: string, locale: string): string => {
  const month = Number(iso.slice(5, 7));
  return MONTHS[(locale in MONTHS ? locale : 'mk') as TLocale][month - 1];
};
