'use client';

import { useLocale, useTranslations } from 'next-intl';
import { ArrowTopRightOnSquareIcon } from '@heroicons/react/20/solid';

import { resolveAssetUrl } from '@/utils/helpers/asset-url.helpers';
import { logoPlateClass } from '@/utils/helpers/logo.helpers';
import { formatDenars } from '@/utils/helpers/price.helpers';
import { DeliveryTerms } from '@/components/indicators/delivery-terms/delivery-terms.component';

import type { IOnlineOfferListProps } from './online-offer-list.types';

// the product page's "Order online": the web shops that have the product,
// each with its delivery terms and a link to its page there. Kept apart from
// the store prices: delivery changes what it really costs
export const OnlineOfferList = ({ offers, sectionClassName }: IOnlineOfferListProps) => {
  const t = useTranslations('OnlineShop');
  const locale = useLocale();

  return (
    <div className={sectionClassName}>
      <h2 className="text-lg font-semibold tracking-tight">{t('title')}</h2>
      <p className="mt-1 text-sm text-slate">{t('subtitle')}</p>
      <ul className="mt-3 flex flex-col divide-y divide-line">
        {offers.map((o) => (
          <li key={o.chain.id}>
            <a
              href={o.url}
              target="_blank"
              rel="noopener noreferrer"
              data-umami-event="online-offer"
              data-umami-event-chain={o.chain.slug}
              className="flex items-center gap-3 rounded-control px-3 py-3 transition-colors hover:bg-teal-soft/50 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-teal"
            >
              {o.chain.logoUrl ? (
                // eslint-disable-next-line @next/next/no-img-element -- external and API-served images, no next/image loader
                <img
                  src={resolveAssetUrl(o.chain.logoUrl)}
                  alt=""
                  className={`size-8 shrink-0 rounded-control border border-line object-contain p-0.5 ${logoPlateClass(o.chain.logoOnDark)}`}
                />
              ) : (
                <span className="size-8 shrink-0" />
              )}
              <span className="min-w-0">
                <span className="flex items-center gap-1 text-sm font-medium text-teal">
                  <span className="truncate">{t('shopName', { chain: o.chain.name })}</span>
                  <ArrowTopRightOnSquareIcon aria-hidden className="size-3.5 shrink-0" />
                </span>
                <span className="block text-xs text-slate">
                  <DeliveryTerms shop={o.shop} />
                </span>
              </span>
              <span className="ml-auto flex shrink-0 flex-col items-end">
                <span className="text-sm font-medium text-foreground tabular-nums">{formatDenars(o.price, locale)}</span>
                {o.regularPrice ? (
                  <span className="text-xs text-slate tabular-nums line-through">{formatDenars(o.regularPrice, locale)}</span>
                ) : null}
              </span>
            </a>
          </li>
        ))}
      </ul>
    </div>
  );
};
