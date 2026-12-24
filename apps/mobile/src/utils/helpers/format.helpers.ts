import { ReceiptTotalKindEnum } from '@smetka/api-client';

// By hand, not Intl: Hermes' Intl data is thin, and the app must print
// prices exactly as apps/web does (its price.helpers.ts / date.helpers.ts).
// Macedonian and Albanian group with a dot and use a decimal comma
// ("1.299 ден", "65,5 den"); English the other way round ("1,299 den").
const DENAR_FORMAT: Record<string, { group: string; decimal: string; unit: string }> = {
  mk: { group: '.', decimal: ',', unit: 'ден' },
  sq: { group: '.', decimal: ',', unit: 'den' },
  en: { group: ',', decimal: '.', unit: 'den' },
};

const MONTH_NAMES: Record<string, string[]> = {
  mk: ['Јануари', 'Февруари', 'Март', 'Април', 'Мај', 'Јуни', 'Јули', 'Август', 'Септември', 'Октомври', 'Ноември', 'Декември'],
  en: ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'],
  sq: ['Janar', 'Shkurt', 'Mars', 'Prill', 'Maj', 'Qershor', 'Korrik', 'Gusht', 'Shtator', 'Tetor', 'Nëntor', 'Dhjetor'],
};

const MONTH_SHORT: Record<string, string[]> = {
  mk: ['јан', 'фев', 'мар', 'апр', 'мај', 'јун', 'јул', 'авг', 'сеп', 'окт', 'ное', 'дек'],
  en: ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'],
  sq: ['jan', 'shk', 'mar', 'pri', 'maj', 'qer', 'korr', 'gush', 'sht', 'tet', 'nën', 'dhj'],
};

const denarFormat = (locale: string) => DENAR_FORMAT[locale] ?? DENAR_FORMAT.mk;

/** 1299 -> "1.299 ден", 65.5 -> "65,5 ден" (mk); whole denars print without decimals, others keep up to two. */
export const formatDenars = (amount: number, locale = 'mk'): string => {
  const f = denarFormat(locale);
  const rounded = Math.round(Math.abs(amount) * 100) / 100;
  const [whole, fraction] = String(rounded).split('.');
  const grouped = whole.replace(/\B(?=(\d{3})+(?!\d))/g, f.group);
  return `${amount < 0 ? '-' : ''}${grouped}${fraction ? `${f.decimal}${fraction}` : ''} ${f.unit}`;
};

/** ISO timestamp -> "28.08.2026", in the device's local time zone (the same in every language). */
export const formatDate = (iso: string): string => {
  const date = new Date(iso);
  const dd = String(date.getDate()).padStart(2, '0');
  const mm = String(date.getMonth() + 1).padStart(2, '0');
  return `${dd}.${mm}.${date.getFullYear()}`;
};

/** ISO timestamp -> "09:05", in the device's time zone. */
export const formatClock = (iso: string): string => {
  const date = new Date(iso);
  return `${String(date.getHours()).padStart(2, '0')}:${String(date.getMinutes()).padStart(2, '0')}`;
};

/** message keys (the Receipts namespace) for what a receipt's total is */
export const TOTAL_LABEL_KEYS = {
  [ReceiptTotalKindEnum.Paid]: 'total',
  [ReceiptTotalKindEnum.Printed]: 'printedTotal',
  [ReceiptTotalKindEnum.Estimated]: 'estimatedTotal',
  [ReceiptTotalKindEnum.Unknown]: 'unknownTotal',
} as const satisfies Record<ReceiptTotalKindEnum, string>;

/** "КАМ · Аеродром"; the chain alone when its branch isn't known, undefined when neither is. */
export const receiptPlace = (receipt: { chainName?: string; storeName?: string }): string | undefined =>
  [receipt.chainName, receipt.storeName].filter(Boolean).join(' · ') || undefined;

/** the calendar month of a timestamp, "2026-12", in the device's time zone like formatDate */
export const monthOf = (iso: string): string => {
  const date = new Date(iso);
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}`;
};

/** "2026-09" -> "Септември 2026" / "September 2026" / "Shtator 2026". */
export const formatMonth = (month: string, locale = 'mk'): string => {
  const [year, monthNumber] = month.split('-');
  const name = (MONTH_NAMES[locale] ?? MONTH_NAMES.mk)[Number(monthNumber) - 1];
  return name ? `${name} ${year}` : month;
};

/** "2026-12-02" -> "2 декември" / "2 December" / "2 dhjetor" (no year): a
 *  calendar day, so no time zone. Only English capitalises months mid-sentence. */
export const formatLongDay = (iso: string, locale = 'mk'): string => {
  const [year, month, day] = iso.slice(0, 10).split('-').map(Number);
  const name = (MONTH_NAMES[locale] ?? MONTH_NAMES.mk)[month - 1];
  // a day the month has: day 0 of the next month is this one's last
  const isDay = Number.isInteger(day) && day >= 1 && day <= new Date(Date.UTC(year, month, 0)).getUTCDate();
  return name && isDay ? `${day} ${locale === 'en' ? name : name.toLowerCase()}` : iso;
};

/** "2026-12-02" -> "дек" / "Dec" / "dhj" (a chart's axis) */
export const formatShortMonth = (iso: string, locale = 'mk'): string =>
  (MONTH_SHORT[locale] ?? MONTH_SHORT.mk)[Number(iso.slice(5, 7)) - 1] ?? iso;

/** 3.2 -> "+3,2%" (mk/sq), "+3.2%" (en); a drop keeps its minus, no change has no sign */
export const formatPercent = (value: number, locale = 'mk'): string =>
  `${value > 0 ? '+' : ''}${String(Math.round(value * 10) / 10).replace('.', denarFormat(locale).decimal)}%`;

/** 1 -> "1", 0.75 -> "0,75" (weighed items, mk/sq), "0.75" (en). */
export const formatQty = (qty: number, locale = 'mk'): string =>
  String(Number(qty.toFixed(3))).replace('.', denarFormat(locale).decimal);

const SIZE_UNITS: Record<string, Record<string, string>> = {
  mk: { g: 'г', kg: 'кг', ml: 'мл', l: 'л', count: 'ком', cm: 'см', m: 'м' },
  sq: { g: 'g', kg: 'kg', ml: 'ml', l: 'l', count: 'copë', cm: 'cm', m: 'm' },
  en: { g: 'g', kg: 'kg', ml: 'ml', l: 'l', count: 'pcs', cm: 'cm', m: 'm' },
};

/** a product's size like apps/web's formatSize: "500 г", "1,5 л", "4 × 1,5 л", "2 pcs" */
export const formatSize = (
  size: { value: number; unit: string; packageSize: number } | undefined,
  locale = 'mk',
): string | undefined => {
  if (!size || size.value <= 0) return undefined;
  const units = SIZE_UNITS[locale] ?? SIZE_UNITS.mk;
  let { value, unit } = size;
  if ((unit === 'g' || unit === 'ml') && value >= 1000) {
    value /= 1000;
    unit = unit === 'g' ? 'kg' : 'l';
  }
  const one = `${formatQty(value, locale)} ${units[unit] ?? unit}`;
  return size.packageSize > 1 ? `${size.packageSize} × ${one}` : one;
};

/** "2027-03" -> "03.2027", as a pack prints its best-before month (the same in every language) */
export const formatMonthNumber = (month: string): string => {
  const [year, number] = month.split('-');
  return `${number}.${year}`;
};
