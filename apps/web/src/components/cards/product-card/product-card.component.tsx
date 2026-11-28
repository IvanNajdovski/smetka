'use client';

import { isAsideOffer, offerKey } from '@/utils/helpers/offer.helpers';
import { useState } from 'react';
import { useLocale, useTranslations } from 'next-intl';

import { Link, usePathname } from '@/i18n/navigation';
import { AnalyticsServices } from '@/utils/services/analytics.services';
import { AnalyticsEventEnum } from '@/utils/constants/analytics.constants';

import { useLocalName } from '@/hooks/use-local-name/use-local-name.hook';
import { ChevronDownIcon } from '@heroicons/react/20/solid';

import { resolveAssetUrl } from '@/utils/helpers/asset-url.helpers';
import { formatDenars } from '@/utils/helpers/price.helpers';

import { FollowButton } from '@/components/buttons/follow-button/follow-button.component';
import { ImageGallery } from '@/components/carousels/image-gallery/image-gallery.component';
import { logoPlateClass } from '@/utils/helpers/logo.helpers';

import { PriceRange } from '@/components/indicators/price-range/price-range.component';
import { ProduceGrade } from '@/components/indicators/produce-grade/produce-grade.component';
import { StoreAvailability } from '@/components/indicators/store-availability/store-availability.component';
import { ProduceGradeEnum } from '@smetka/shared-types';

import { OFFERS_SHOWN } from './product-card.constants';
import { productBadge } from './product-card.helpers';
import type { IProductCardProps } from './product-card.types';

// a product on the home page: its photos (a swipeable gallery when there
// are several), an optional heart for logged-in users, the discount badge,
// the brand (logo and name, to its page) and the name (photos and name open
// the product page). With offers (deals): one row per chain, cheapest first,
// the first three and "View more" for the rest. Without (the hero): the
// price and the market average, with no chain named: the hero slide is
// that chain's, so every price on it is from there.
export const ProductCard = ({ product, offers, showFollow = true }: IProductCardProps) => {
  const t = useTranslations('ProductCard');
  const locale = useLocale();
  const localName = useLocalName();
  const [isExpanded, setIsExpanded] = useState(false);

  const name = localName({ mk: product.name, en: product.nameEn });
  const brandName = product.brand ? localName({ mk: product.brand.name, en: product.brand.nameEn }) : undefined;
  const badge = productBadge(product);
  const images = product.imageUrls?.length ? product.imageUrls : product.imageUrl ? [product.imageUrl] : [];
  const rows = offers ?? [];
  const shownRows = isExpanded ? rows : rows.slice(0, OFFERS_SHOWN);
  const hiddenRows = rows.length - OFFERS_SHOWN;
  const productHref = `/products/${product.goldProductId}`;
  const pathname = usePathname();
  const from = pathname === '/' ? 'home' : (pathname.split('/')[1]?.replace(/s$/, '') ?? 'other');
  const trackOpen = () => AnalyticsServices.track(AnalyticsEventEnum.OpenProduct, { from });

  return (
    <article className="group relative flex h-full flex-col overflow-hidden rounded-card border border-line bg-surface transition-shadow hover:shadow-xl hover:shadow-ink/10">
      <div className="relative">
        <ImageGallery images={images} alt={name} href={productHref} onOpen={trackOpen} />
        {showFollow ? (
          <FollowButton goldProductId={product.goldProductId} name={name} className="absolute top-3 right-3 z-10" />
        ) : null}
        {badge ? (
          <span
            className={`absolute top-3 left-3 rounded-chip px-2 py-0.5 text-xs font-semibold ${
              badge.tone === 'promo' ? 'bg-amber text-ink' : 'bg-teal text-paper'
            }`}
          >
            −{badge.pct}%
          </span>
        ) : null}
      </div>

      <div className="flex flex-1 flex-col gap-2 p-3">
        {/* always takes its line, so names line up across a row whether or not there's a brand */}
        <p className="flex h-4 min-w-0 items-center text-xs font-medium text-slate">
          {product.brand ? (
            <Link
              href={`/brands/${product.brand.id}`}
              className="-my-1 flex min-w-0 items-center gap-1.5 py-1 hover:text-teal focus-visible:outline-2 focus-visible:outline-teal"
            >
              {product.brand.logoUrl ? (
                // eslint-disable-next-line @next/next/no-img-element -- external and API-served images, no next/image loader
                <img
                  src={resolveAssetUrl(product.brand.logoUrl)}
                  alt=""
                  loading="lazy"
                  className={`size-4 shrink-0 rounded-sm object-contain p-px ${logoPlateClass(product.brand.logoOnDark)}`}
                />
              ) : null}
              <span className="truncate">{brandName}</span>
            </Link>
          ) : null}
        </p>
        <h3 className="min-h-10 text-sm leading-5 font-medium text-foreground" title={name}>
          {/* the whole two-line block is the link: a 40px tap target */}
          <Link href={productHref} onClick={trackOpen} className="line-clamp-2 min-h-10 hover:text-teal focus-visible:outline-2 focus-visible:outline-teal">
            {name}
          </Link>
        </h3>
        <div className="w-14 border-b border-line" />

        {rows.length ? (
          <div className="mt-auto flex flex-col">
            <ul aria-label={t('pricesLabel')} className="@container flex flex-col divide-y divide-line">
              {shownRows.map((o, i) => (
                <li key={offerKey(o)} className="flex min-w-0 items-center gap-2 py-1.5 first:pt-0">
                  {o.chain.logoUrl ? (
                    // eslint-disable-next-line @next/next/no-img-element -- external and API-served images, no next/image loader
                    <img
                      src={resolveAssetUrl(o.chain.logoUrl)}
                      alt=""
                      loading="lazy"
                      className={`size-5 shrink-0 rounded-sm border border-line object-contain ${logoPlateClass(o.chain.logoOnDark)}`}
                    />
                  ) : (
                    <span aria-hidden className="size-5 shrink-0" />
                  )}
                  <span className={`truncate text-xs ${i === 0 && !isAsideOffer(o) ? 'font-medium text-ink-2' : 'text-slate'}`}>{o.chain.name}</span>
                  {o.unconfirmed ? (
                    <span
                      className="shrink-0 text-[11px] text-slate"
                      title={t('unconfirmedTitle', { stores: o.unconfirmed.stores, total: o.unconfirmed.stores30d })}
                    >
                      {t('unconfirmed', { stores: o.unconfirmed.stores, total: o.unconfirmed.stores30d })}
                    </span>
                  ) : null}
                  {o.grade !== undefined || o.secondClass ? <ProduceGrade grade={o.grade ?? ProduceGradeEnum.Second} /> : null}
                  {/* in a narrow card (two across on a phone) the old price goes under
                      the new one, so the chain name keeps room */}
                  {/* the price, with the store-availability pie under it */}
                  <span className="ml-auto flex shrink-0 flex-col items-end gap-0.5">
                    <span className="flex flex-col-reverse items-end leading-tight @[13rem]:flex-row @[13rem]:items-baseline @[13rem]:gap-1.5">
                      {o.regularPrice ? (
                        <span className="text-[11px] text-slate line-through">{formatDenars(o.regularPrice, locale)}</span>
                      ) : null}
                      <span
                        className={
                          i === 0 && !isAsideOffer(o)
                            ? 'text-base font-semibold text-foreground'
                            : isAsideOffer(o)
                              ? 'text-xs text-slate'
                              : 'text-xs font-medium text-ink-2'
                        }
                      >
                        {formatDenars(o.price, locale)}
                      </span>
                    </span>
                    {(o.availability || o.priceRange) && !o.unconfirmed ? (
                      <span className="flex items-center gap-1.5">
                        {o.priceRange ? <PriceRange priceRange={o.priceRange} /> : null}
                        {o.availability ? <StoreAvailability availability={o.availability} /> : null}
                      </span>
                    ) : null}
                  </span>
                </li>
              ))}
            </ul>
            {hiddenRows > 0 ? (
              <button
                type="button"
                onClick={() => setIsExpanded((v) => !v)}
                aria-expanded={isExpanded}
                className="-mb-1 inline-flex w-fit items-center gap-1 py-1 text-xs font-medium text-teal hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-teal"
              >
                {isExpanded ? t('showLess') : t('viewMore', { count: hiddenRows })}
                <ChevronDownIcon aria-hidden className={`size-4 transition-transform ${isExpanded ? 'rotate-180' : ''}`} />
              </button>
            ) : null}
          </div>
        ) : (
          <div className="mt-auto flex flex-col gap-1">
            <p className="flex flex-wrap items-baseline gap-x-2">
              <span className="text-base font-semibold text-foreground">{formatDenars(product.price, locale)}</span>
              {product.regularPrice ? (
                <span className="text-xs text-slate line-through">{formatDenars(product.regularPrice, locale)}</span>
              ) : product.marketPrice ? (
                <span className="text-xs text-slate">{t('average', { price: formatDenars(product.marketPrice, locale) })}</span>
              ) : null}
            </p>
          </div>
        )}
      </div>
    </article>
  );
};
