import { cardVerdict, isCheckOf } from '@smetka/api-client';
import { PriceRecordEnum, PriceVerdictEnum } from '@smetka/shared-types';
import { Text } from 'react-native';
import { useTranslations } from 'use-intl';

import { usePriceCheckQuery } from '@/api/queries/landing/landing.queries';
import { usePriceRecordLabel } from '@/hooks/use-price-record-label/use-price-record-label.hook';

interface IProps {
  productId: string;
  /** the price the card shows */
  price: number;
}
// A card's "Lowest in 3 months" or "Highest since August 2026" (the longest
// time it holds for), else "Good price" or "Higher than usual"; nothing for a
// usual price. It arrives after the card, so it goes where the card
// already has the room.
export const PriceVerdict = ({ productId, price }: IProps) => {
  const t = useTranslations('PriceCheck');
  const recordLabel = usePriceRecordLabel();
  const { data } = usePriceCheckQuery(productId);
  const record = isCheckOf(data, price) ? data.record : undefined;
  if (record) {
    return (
      <Text
        numberOfLines={1}
        className={`shrink text-xs font-medium ${record.kind === PriceRecordEnum.Lowest ? 'text-teal' : 'text-danger'}`}
      >
        {recordLabel(record)}
      </Text>
    );
  }
  const verdict = cardVerdict(data, price);
  if (!data || !verdict) return null;

  return (
    <Text
      numberOfLines={1}
      className={`shrink text-xs font-medium ${verdict === PriceVerdictEnum.High ? 'text-slate' : 'text-teal'}`}
    >
      {verdict === PriceVerdictEnum.Lowest ? t('lowestDays', { days: data.days }) : t(verdict)}
    </Text>
  );
};
