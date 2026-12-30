'use client';

import { ArrowTopRightOnSquareIcon } from '@heroicons/react/20/solid';
import { useLocale, useTranslations } from 'next-intl';

import { ChainMark } from '@/components/indicators/chain-mark/chain-mark.component';
import { useLocalName } from '@/hooks/use-local-name/use-local-name.hook';
import { formatDenars } from '@/utils/helpers/price.helpers';

import type { IShopOnlineOptionCardProps } from './shop-online-option-card.types';

const LINK =
  'inline-flex items-center gap-1 font-medium text-teal hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-teal';

// "Or order online", under the trip: the one web shop with at least half of
// the list, what the products cost there and what delivery adds, and each
// product's page to order it from. Beside the trip, never in its totals.
export const ShopOnlineOptionCard = ({ shop }: IShopOnlineOptionCardProps) => {
  const t = useTranslations('OnlineShop');
  const ts = useTranslations('Shop');
  const locale = useLocale();
  const localName = useLocalName();
  const online = shop.result?.online;
  if (!online) return null;

  const { chain, delivery, items, subtotal } = online;
  const { deliveryDays: days, freeDeliveryFrom: free } = online.shop;
  const names = new Map(shop.products.map((p) => [p.goldProductId, localName({ mk: p.name, en: p.nameEn })]));
  const deliveryText =
    delivery === undefined ? t('unknown') : delivery === 0 ? t('deliveryFree') : t('plusDelivery', { fee: formatDenars(delivery, locale) });
  const notes = [
    deliveryText,
    // an order below the limit: what would make delivery free
    delivery !== 0 && free !== undefined ? t('free', { from: formatDenars(free, locale) }) : '',
    days ? t('days', days) : '',
  ].filter(Boolean);

  return (
    <section aria-label={t('orOnline')} className="rounded-card border border-line bg-surface p-4">
      <p className="text-xs font-medium tracking-wide text-slate uppercase">{t('orOnline')}</p>
      <div className="mt-2 flex items-center gap-3">
        <ChainMark logoUrl={chain.logoUrl} logoOnDark={chain.logoOnDark} name={chain.name} size="lg" />
        <div className="min-w-0 flex-1">
          <a
            href={online.shop.url}
            target="_blank"
            rel="noopener noreferrer"
            data-umami-event="online-plan"
            data-umami-event-chain={chain.slug}
            className={`${LINK} max-w-full text-sm`}
          >
            <span className="truncate">{t('shopName', { chain: chain.name })}</span>
            <ArrowTopRightOnSquareIcon aria-hidden className="size-3.5 shrink-0" />
          </a>
          <p className="text-xs text-slate">{ts('foundOf', { found: items.length, total: shop.productCount })}</p>
          <p className="text-xs text-slate">{notes.join(' · ')}</p>
        </div>
        <p className="shrink-0 text-xl font-semibold tracking-tight whitespace-nowrap text-foreground tabular-nums">
          {formatDenars(subtotal, locale)}
        </p>
      </div>
      <details className="mt-3 border-t border-line pt-2 text-sm">
        <summary className="cursor-pointer text-xs font-medium text-teal focus-visible:outline-2 focus-visible:outline-teal">
          {t('seeProducts')}
        </summary>
        <ul className="mt-2 flex flex-col gap-2">
          {items.map((i) => (
            <li key={i.goldProductId} className="flex items-baseline justify-between gap-3">
              <a href={i.url} target="_blank" rel="noopener noreferrer" className="min-w-0 text-foreground hover:text-teal hover:underline focus-visible:outline-2 focus-visible:outline-teal">
                {names.get(i.goldProductId)}
                {i.quantity !== 1 ? <span className="text-slate"> × {i.quantity}</span> : null}
              </a>
              <span className="shrink-0 tabular-nums">{formatDenars(i.price * i.quantity, locale)}</span>
            </li>
          ))}
        </ul>
      </details>
    </section>
  );
};
