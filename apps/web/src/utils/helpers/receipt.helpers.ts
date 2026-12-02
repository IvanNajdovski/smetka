import { formatDay } from '@/utils/helpers/date.helpers';

/** A purchase time as the Skopje calendar day ("28 Nov 2026"); receipts are Skopje wall time. */
export const formatPurchaseDay = (iso: string, locale: string): string =>
  formatDay(new Date(iso).toLocaleDateString('sv-SE', { timeZone: 'Europe/Skopje' }), locale);

/** a receipt's name: chain, store, and when it was bought ("Кам · Аеродром · 28 Nov 2026, 14:32") */
export const receiptTitle = (
  receipt: { chainName?: string; storeName?: string; purchasedAt: string },
  locale: string,
  unknownStore: string,
): string =>
  `${[receipt.chainName, receipt.storeName].filter(Boolean).join(' · ') || unknownStore} · ${formatPurchaseDay(receipt.purchasedAt, locale)}, ${formatPurchaseTime(receipt.purchasedAt)}`;

/** "14:32", Skopje time */
export const formatPurchaseTime = (iso: string): string =>
  new Date(iso).toLocaleTimeString('en-GB', { timeZone: 'Europe/Skopje', hour: '2-digit', minute: '2-digit' });
