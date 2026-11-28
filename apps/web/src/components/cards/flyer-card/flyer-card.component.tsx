import { useTranslations } from 'next-intl';

import { resolveAssetUrl } from '@/utils/helpers/asset-url.helpers';

import { flyerLabel, flyerValidity } from './flyer-card.helpers';
import type { IFlyerCardProps } from './flyer-card.types';

// one flyer as its cover, tilted like a leaflet on a counter (straightens on
// hover), with a short label on it. The whole cover opens our archived PDF
// when the chain publishes one, else the chain's own flipbook page.
export const FlyerCard = ({ flyer, chainName, compact = false }: IFlyerCardProps) => {
  const href = flyer.pdfUrl ? resolveAssetUrl(flyer.pdfUrl) : flyer.viewerUrl;
  const t = useTranslations('Flyer');
  const label = flyerLabel(flyer, t('fallbackLabel', { chain: chainName }));
  const validity = flyerValidity(flyer, t);
  const description = [t('description', { chain: chainName, label }), validity].filter(Boolean).join(', ');

  return (
    <a
      href={href}
      data-umami-event="chain-flyer"
      data-umami-event-chain={chainName}
      target="_blank"
      rel="noopener noreferrer"
      aria-label={t('newTab', { description })}
      title={description}
      className={`group relative block h-24 w-18 shrink-0 rotate-6 overflow-hidden rounded-md border border-line bg-surface shadow-xl shadow-ink/25 transition-transform hover:rotate-0 hover:scale-105 focus-visible:rotate-0 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-teal motion-reduce:transition-none sm:h-28 sm:w-21 ${compact ? 'lg:h-18 lg:w-14' : ''}`}
    >
      {flyer.coverUrl ? (
        // eslint-disable-next-line @next/next/no-img-element -- external and API-served images, no next/image loader
        <img src={resolveAssetUrl(flyer.coverUrl)} alt="" loading="lazy" className="h-full w-full object-cover object-top" />
      ) : null}
      <span className="absolute inset-x-0 bottom-0 truncate bg-ink/75 px-1.5 py-1 text-center text-[10px] font-medium text-paper">
        {label}
      </span>
    </a>
  );
};
