import { priceRecordKey } from '@smetka/api-client';
import type { IPriceRecord } from '@smetka/shared-types';
import { useTranslations } from 'use-intl';

import { useLocale } from '@/context/locale/useLocale.hook';
import { formatMonth } from '@/utils/helpers/format.helpers';

/** "Lowest in 3 months" / "Highest since August 2026", in the app's language */
export const usePriceRecordLabel = () => {
  const { locale } = useLocale();
  const t = useTranslations('PriceCheck');
  return (record: IPriceRecord): string => {
    const since = record.since ? formatMonth(record.since.slice(0, 7), locale) : '';
    // only English capitalises months mid-sentence
    return t(priceRecordKey(record), {
      days: 30,
      months: record.months ?? 0,
      since: locale === 'en' ? since : since.toLowerCase(),
    });
  };
};
