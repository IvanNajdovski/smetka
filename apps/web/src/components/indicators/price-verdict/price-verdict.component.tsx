'use client';

import { cardVerdict, isCheckOf, priceRecordKey } from '@smetka/api-client';
import { PriceRecordEnum, PriceVerdictEnum } from '@smetka/shared-types';
import { useLocale, useTranslations } from 'next-intl';

import { usePriceCheckQuery } from '@/api/queries/landing/landing.queries';
import { formatMonth } from '@/utils/helpers/date.helpers';

import type { IPriceVerdictProps } from './price-verdict.types';

// what is unusual about a product's lowest price: "Lowest in 3 months" /
// "Highest since August 2026" (a record, the longest time it holds for), else
// on a card "Good price" or "Higher than usual"; nothing for a usual price.
// It arrives after the page, so a card keeps a line for it. `asBadge`: the
// product page's chip, records only
export const PriceVerdict = ({ productId, price, asBadge = false }: IPriceVerdictProps) => {
  const t = useTranslations('PriceVerdict');
  const locale = useLocale();
  const { data } = usePriceCheckQuery(productId);
  const record = isCheckOf(data, price) ? data.record : undefined;
  if (record) {
    const label = t(priceRecordKey(record), {
      days: data?.days ?? 0,
      months: record.months ?? 0,
      since: record.since ? formatMonth(record.since.slice(0, 7), locale) : '',
    });
    const isLowest = record.kind === PriceRecordEnum.Lowest;
    return asBadge ? (
      <span
        className={`mb-1 rounded-chip px-2.5 py-0.5 text-xs font-semibold ${isLowest ? 'bg-teal-soft text-teal' : 'bg-danger-soft text-danger'}`}
      >
        {label}
      </span>
    ) : (
      <span className={`truncate text-xs font-medium ${isLowest ? 'text-teal' : 'text-danger'}`}>{label}</span>
    );
  }
  const verdict = asBadge ? undefined : cardVerdict(data, price);
  if (!data || !verdict) return null;

  return (
    <span className={`truncate text-xs font-medium ${verdict === PriceVerdictEnum.High ? 'text-slate' : 'text-teal'}`}>
      {verdict === PriceVerdictEnum.Lowest ? t('lowestDays', { days: data.days }) : t(verdict)}
    </span>
  );
};
