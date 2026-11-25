import type { IChainFlyer } from '@smetka/shared-types';
import type { useTranslations } from 'next-intl';

const shortDate = (iso: string): string => {
  const [, month, day] = iso.split('-');
  return `${Number(day)}.${Number(month)}.`;
};

/** "Valid 16.11.–22.11." when the chain prints dates, else nothing */
export const flyerValidity = (
  flyer: IChainFlyer,
  t: ReturnType<typeof useTranslations<'Flyer'>>,
): string | undefined => {
  if (flyer.validFrom && flyer.validTo) return t('validRange', { from: shortDate(flyer.validFrom), to: shortDate(flyer.validTo) });
  if (flyer.validTo) return t('validUntil', { to: shortDate(flyer.validTo) });
  return undefined;
};

const DATES_RE = /\s*[•·]?\s*\d{1,2}\.\d{1,2}\.?\s*[-–]\s*\d{1,2}\.\d{1,2}\.?(\d{4})?\s*/g;

/** the label on the cover: the chain's title without its dates or bullet,
 *  in sentence case when the chain shouts ("КАТАЛОГ ОХРИД" -> "Каталог Охрид"
 *  keeps the town capitalised) */
export const flyerLabel = (flyer: IChainFlyer, fallback: string): string => {
  const title = (flyer.title ?? '').replace(DATES_RE, ' ').replace(/\s+/g, ' ').trim();
  if (!title) return fallback;
  if (title !== title.toLocaleUpperCase('mk')) return title;
  return title
    .toLocaleLowerCase('mk')
    .split(' ')
    .map((w, i) => (i === 0 || !/^(каталог|леток|флаер)$/.test(w) ? w.charAt(0).toLocaleUpperCase('mk') + w.slice(1) : w))
    .join(' ');
};
