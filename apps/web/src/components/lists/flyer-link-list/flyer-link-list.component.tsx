import { useTranslations } from 'next-intl';
import { ArrowTopRightOnSquareIcon } from '@heroicons/react/16/solid';

import { Link } from '@/i18n/navigation';
import { resolveAssetUrl } from '@/utils/helpers/asset-url.helpers';
import { flyerHref } from '@/utils/helpers/flyer-url.helpers';
import { flyerLabel, flyerValidity } from '@/components/cards/flyer-card/flyer-card.helpers';

import { FLYER_LINK_CLASS } from './flyer-link-list.constants';
import type { IFlyerLinkListProps } from './flyer-link-list.types';

// The chain page header's flyers: a compact grid of rows (a small upright
// cover, the flyer's name and dates), so five town catalogs fit beside the
// price panel without a scrolling strip. Each row opens the flyer in the
// site's own viewer, or the chain's own flipbook (new tab) when we hold no
// PDF of it.
export const FlyerLinkList = ({ flyers, chainName, chainSlug, className = '' }: IFlyerLinkListProps) => {
  const t = useTranslations('Flyer');
  return (
    <ul aria-label={t('listLabel', { chain: chainName })} className={`grid gap-2 sm:grid-cols-2 ${className}`}>
      {flyers.map((flyer) => {
        const { href, external } = flyerHref(flyer, chainSlug);
        const label = flyerLabel(flyer, t('fallbackLabel', { chain: chainName }));
        const validity = flyerValidity(flyer, t);
        const description = [t('description', { chain: chainName, label }), validity].filter(Boolean).join(', ');
        const content = (
          <>
            <span className="h-14 w-10 shrink-0 overflow-hidden rounded-chip border border-line bg-photo">
              {flyer.coverUrl ? (
                // eslint-disable-next-line @next/next/no-img-element -- external and API-served images, no next/image loader
                <img src={resolveAssetUrl(flyer.coverUrl)} alt="" loading="lazy" className="size-full object-cover object-top" />
              ) : null}
            </span>
            <span className="min-w-0 flex-1">
              <span className="block truncate text-sm font-medium text-foreground group-hover:text-teal">{label}</span>
              {validity ? <span className="block truncate text-xs text-slate">{validity}</span> : null}
            </span>
            {external ? <ArrowTopRightOnSquareIcon aria-hidden className="size-3.5 shrink-0 text-slate" /> : null}
          </>
        );
        return (
          <li key={flyer.id} className="min-w-0">
            {external ? (
              <a
                href={href}
                data-umami-event="chain-flyer"
                data-umami-event-chain={chainName}
                target="_blank"
                rel="noopener noreferrer"
                aria-label={t('newTab', { description })}
                className={FLYER_LINK_CLASS}
              >
                {content}
              </a>
            ) : (
              <Link
                href={href}
                data-umami-event="chain-flyer"
                data-umami-event-chain={chainName}
                aria-label={description}
                className={FLYER_LINK_CLASS}
              >
                {content}
              </Link>
            )}
          </li>
        );
      })}
    </ul>
  );
};
