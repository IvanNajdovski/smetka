import { formatDay } from '@/utils/helpers/date.helpers';

/** A purchase time as the Skopje calendar day ("28 Nov 2026"); receipts are Skopje wall time. */
export const formatPurchaseDay = (iso: string, locale: string): string =>
  formatDay(new Date(iso).toLocaleDateString('sv-SE', { timeZone: 'Europe/Skopje' }), locale);

/** "14:32", Skopje time */
export const formatPurchaseTime = (iso: string): string =>
  new Date(iso).toLocaleTimeString('en-GB', { timeZone: 'Europe/Skopje', hour: '2-digit', minute: '2-digit' });
