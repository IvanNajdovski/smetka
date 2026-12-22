import { cardVerdict } from '@smetka/api-client';
import { PriceVerdictEnum } from '@smetka/shared-types';
import { Text } from 'react-native';
import { useTranslations } from 'use-intl';

import { usePriceCheckQuery } from '@/api/queries/landing/landing.queries';

interface IProps {
  productId: string;
  /** the price the card shows */
  price: number;
}
// A card's "Lowest in 30 days", "Good price" or "Higher than usual"; nothing
// for a usual price. It arrives after the card, so it goes where the card
// already has the room.
export const PriceVerdict = ({ productId, price }: IProps) => {
  const t = useTranslations('PriceCheck');
  const { data } = usePriceCheckQuery(productId);
  const verdict = cardVerdict(data, price);
  if (!data || !verdict) return null;

  return (
    <Text
      numberOfLines={1}
      className={`shrink text-xs font-medium ${verdict === PriceVerdictEnum.High ? 'text-slate' : 'text-teal'}`}
    >
      {verdict === PriceVerdictEnum.Lowest ? t('cardLowest', { days: data.days }) : t(verdict)}
    </Text>
  );
};
