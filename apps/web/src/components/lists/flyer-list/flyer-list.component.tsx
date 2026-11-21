import { FlyerCard } from '@/components/cards/flyer-card/flyer-card.component';

import type { IFlyerListProps } from './flyer-list.types';

// a chain's current flyers side by side, the main one first (Spar adds its
// town catalogs); scrolls sideways when they don't fit
export const FlyerList = ({ flyers, chainName }: IFlyerListProps) => (
  <ul aria-label={`${chainName} flyers`} className="flex gap-5 overflow-x-auto p-2 sm:gap-6 sm:overflow-visible">
    {flyers.map((flyer) => (
      <li key={flyer.pdfUrl ?? flyer.coverUrl ?? flyer.viewerUrl}>
        <FlyerCard flyer={flyer} chainName={chainName} />
      </li>
    ))}
  </ul>
);
