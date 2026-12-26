'use client';

import { useTranslations } from 'next-intl';
import { ArrowTopRightOnSquareIcon, ShoppingCartIcon } from '@heroicons/react/20/solid';

import { DeliveryTerms } from '@/components/indicators/delivery-terms/delivery-terms.component';

import type { IOnlineShopCardProps } from './online-shop-card.types';

// the chain page's web shop, above its stores: delivery terms and a link
export const OnlineShopCard = ({ shop, chainName, chainSlug }: IOnlineShopCardProps) => {
  const t = useTranslations('OnlineShop');

  return (
    <section aria-labelledby="online-shop-heading" className="mt-14">
      <h2 id="online-shop-heading" className="mb-4 text-xl font-semibold tracking-tight">
        {t('shopTitle')}
      </h2>
      <div className="flex flex-wrap items-center gap-x-6 gap-y-4 rounded-card border border-line bg-surface p-4">
        <div className="flex min-w-0 flex-1 basis-64 items-start gap-3">
          <ShoppingCartIcon aria-hidden className="mt-0.5 size-5 shrink-0 text-teal" />
          <div className="min-w-0">
            <p className="font-medium text-foreground">{t('shopName', { chain: chainName })}</p>
            <p className="text-sm text-slate">
              <DeliveryTerms shop={shop} />
            </p>
            {shop.termsUrl ? (
              <a
                href={shop.termsUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-block py-1 text-sm font-medium text-teal hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-teal"
              >
                {t('terms')}
              </a>
            ) : null}
          </div>
        </div>
        <a
          href={shop.url}
          target="_blank"
          rel="noopener noreferrer"
          data-umami-event="online-shop"
          data-umami-event-chain={chainSlug}
          className="inline-flex items-center justify-center gap-1.5 rounded-control bg-ink px-4 py-2.5 text-sm font-medium text-paper transition-colors hover:bg-ink-hover focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-teal"
        >
          {t('open')}
          <ArrowTopRightOnSquareIcon aria-hidden className="size-4" />
        </a>
      </div>
    </section>
  );
};
