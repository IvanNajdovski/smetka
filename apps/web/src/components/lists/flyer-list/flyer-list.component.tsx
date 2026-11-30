import { useTranslations } from 'next-intl';

import { FlyerCard } from '@/components/cards/flyer-card/flyer-card.component';

import type { IFlyerListProps } from './flyer-list.types';

// a chain's current flyers side by side, the main one first (Spar adds its
// town catalogs); scrolls sideways when they don't fit
export const FlyerList = ({ flyers, chainName, large = false }: IFlyerListProps) => {
  const t = useTranslations('Flyer');
  return (
  <ul aria-label={t('listLabel', { chain: chainName })} className={`flex gap-5 overflow-x-auto p-2 sm:gap-6 sm:overflow-visible ${large ? 'lg:justify-center lg:gap-8 lg:overflow-x-auto' : ''}`}>
    {flyers.map((flyer) => (
      <li key={flyer.pdfUrl ?? flyer.coverUrl ?? flyer.viewerUrl}>
        <FlyerCard flyer={flyer} chainName={chainName} large={large} />
      </li>
    ))}
  </ul>
  );
};
