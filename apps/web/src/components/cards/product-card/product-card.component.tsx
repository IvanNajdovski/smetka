'use client';

import { isAsideOffer, offerKey } from '@/utils/helpers/offer.helpers';
import { useState } from 'react';
import Link from 'next/link';
import { ChevronDownIcon } from '@heroicons/react/20/solid';

import { resolveAssetUrl } from '@/utils/helpers/asset-url.helpers';
import { formatDenars } from '@/utils/helpers/price.helpers';

import { FollowButton } from '@/components/buttons/follow-button/follow-button.component';
import { ImageGallery } from '@/components/carousels/image-gallery/image-gallery.component';
import { logoPlateClass } from '@/utils/helpers/logo.helpers';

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
  const [isExpanded, setIsExpanded] = useState(false);

  const name = product.nameEn ?? product.name;
  const brandName = product.brand ? (product.brand.nameEn ?? product.brand.name) : undefined;
  const badge = productBadge(product);
  const images = product.imageUrls?.length ? product.imageUrls : product.imageUrl ? [product.imageUrl] : [];
  const rows = offers ?? [];
  const shownRows = isExpanded ? rows : rows.slice(0, OFFERS_SHOWN);
  const hiddenRows = rows.length - OFFERS_SHOWN;
  const productHref = `/products/${product.goldProductId}`;

  return (
    <article className="group relative flex h-full flex-col overflow-hidden rounded-card border border-line bg-surface transition-shadow hover:shadow-xl hover:shadow-ink/10">
      <div className="relative">
        <ImageGallery images={images} alt={name} href={productHref} />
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
              className="flex min-w-0 items-center gap-1.5 hover:text-teal focus-visible:outline-2 focus-visible:outline-teal"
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
        <h3 className="line-clamp-2 min-h-10 text-sm leading-5 font-medium text-foreground" title={name}>
          <Link href={productHref} className="hover:text-teal focus-visible:outline-2 focus-visible:outline-teal">
            {name}
          </Link>
        </h3>
        <div className="w-14 border-b border-line" />

        {rows.length ? (
          <div className="mt-auto flex flex-col">
            <ul aria-label="Price at each chain, cheapest first" className="flex flex-col divide-y divide-line">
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
                      title={`Only at ${o.unconfirmed.stores} of the ${o.unconfirmed.stores30d} stores that had it this month`}
                    >
                      {o.unconfirmed.stores}/{o.unconfirmed.stores30d} stores
                    </span>
                  ) : null}
                  {o.secondClass ? (
                    <span className="shrink-0 rounded-chip border border-line px-1 text-[11px] text-ink-2" title="The chain's lower-grade produce; not counted as cheapest">
                      2nd class
                    </span>
                  ) : null}
                  <span className="ml-auto flex shrink-0 items-baseline gap-1.5">
                    {o.regularPrice ? (
                      <span className="text-[11px] text-slate line-through">{formatDenars(o.regularPrice)}</span>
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
                      {formatDenars(o.price)}
                    </span>
                  </span>
                </li>
              ))}
            </ul>
            {hiddenRows > 0 ? (
              <button
                type="button"
                onClick={() => setIsExpanded((v) => !v)}
                aria-expanded={isExpanded}
                className="mt-1 inline-flex w-fit items-center gap-1 text-xs font-medium text-teal hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-teal"
              >
                {isExpanded ? 'Show less' : `View ${hiddenRows} more`}
                <ChevronDownIcon aria-hidden className={`size-4 transition-transform ${isExpanded ? 'rotate-180' : ''}`} />
              </button>
            ) : null}
          </div>
        ) : (
          <div className="mt-auto flex flex-col gap-1">
            <p className="flex flex-wrap items-baseline gap-x-2">
              <span className="text-base font-semibold text-foreground">{formatDenars(product.price)}</span>
              {product.regularPrice ? (
                <span className="text-xs text-slate line-through">{formatDenars(product.regularPrice)}</span>
              ) : product.marketPrice ? (
                <span className="text-xs text-slate">avg {formatDenars(product.marketPrice)}</span>
              ) : null}
            </p>
          </div>
        )}
      </div>
    </article>
  );
};
