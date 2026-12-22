'use client';

import { cardVerdict } from '@smetka/api-client';
import { PriceVerdictEnum } from '@smetka/shared-types';
import { useTranslations } from 'next-intl';

import { usePriceCheckQuery } from '@/api/queries/landing/landing.queries';

interface IPriceVerdictProps {
  productId: string;
  /** the price the card shows */
  price: number;
}

// a card's "Lowest in 30 days", "Good price" or "Higher than usual"; nothing
// for a usual price. It arrives after the card, so it goes where the card
// already has the room
export const PriceVerdict = ({ productId, price }: IPriceVerdictProps) => {
  const t = useTranslations('PriceVerdict');
  const { data } = usePriceCheckQuery(productId);
  const verdict = cardVerdict(data, price);
  if (!data || !verdict) return null;

  return (
    <span className={`truncate text-xs font-medium ${verdict === PriceVerdictEnum.High ? 'text-slate' : 'text-teal'}`}>
      {verdict === PriceVerdictEnum.Lowest ? t('lowest', { days: data.days }) : t(verdict)}
    </span>
  );
};
