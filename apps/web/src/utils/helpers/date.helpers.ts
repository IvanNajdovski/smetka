import type { TLocale } from '@/i18n/routing';

// by hand, not Intl: Node's locale data differs from the browser's, and a
// server-rendered page must print the same text on both
const MONTHS: Record<TLocale, string[]> = {
  en: ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'],
  mk: ['јан', 'фев', 'мар', 'апр', 'мај', 'јун', 'јул', 'авг', 'сеп', 'окт', 'ное', 'дек'],
  sq: ['jan', 'shk', 'mar', 'pri', 'maj', 'qer', 'korr', 'gush', 'sht', 'tet', 'nën', 'dhj'],
};

const MONTHS_LONG: Record<TLocale, string[]> = {
  en: ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'],
  mk: ['јануари', 'февруари', 'март', 'април', 'мај', 'јуни', 'јули', 'август', 'септември', 'октомври', 'ноември', 'декември'],
  sq: ['janar', 'shkurt', 'mars', 'prill', 'maj', 'qershor', 'korrik', 'gusht', 'shtator', 'tetor', 'nëntor', 'dhjetor'],
};

/** "2 December" / "2 декември" / "2 dhjetor" (no year; the date part of an ISO string, as UTC) */
export const formatLongDay = (iso: string, locale: string): string => {
  const [, month, day] = iso.slice(0, 10).split('-').map(Number);
  const months = MONTHS_LONG[(locale in MONTHS_LONG ? locale : 'mk') as TLocale];
  return `${day} ${months[month - 1]}`;
};

/** "2026-12" -> "December 2026" / "декември 2026" / "dhjetor 2026" */
export const formatMonth = (month: string, locale: string): string => {
  const [year, number] = month.split('-').map(Number);
  return `${MONTHS_LONG[(locale in MONTHS_LONG ? locale : 'mk') as TLocale][number - 1]} ${year}`;
};

/** "2027-03" -> "03.2027", as a pack prints its best-before month (the same in every language) */
export const formatMonthNumber = (month: string): string => {
  const [year, number] = month.split('-');
  return `${number}.${year}`;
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
