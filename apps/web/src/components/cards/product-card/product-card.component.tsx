'use client';

import { ProductActions } from '@/components/buttons/product-actions/product-actions.component';
import { isAsideOffer, offerKey } from '@/utils/helpers/offer.helpers';
import { useLocale, useTranslations } from 'next-intl';
import { Popover, PopoverButton, PopoverPanel } from '@headlessui/react';

import { Link, usePathname } from '@/i18n/navigation';
import { AnalyticsServices } from '@/utils/services/analytics.services';
import { AnalyticsEventEnum } from '@/utils/constants/analytics.constants';

import { useLocalName } from '@/hooks/use-local-name/use-local-name.hook';
import { ChevronDownIcon, ChevronRightIcon, CubeIcon } from '@heroicons/react/20/solid';

import { categoryPath } from '@/utils/helpers/category-path.helpers';
import { resolveAssetUrl } from '@/utils/helpers/asset-url.helpers';
import { formatDenars } from '@/utils/helpers/price.helpers';

import { ImageGallery } from '@/components/carousels/image-gallery/image-gallery.component';
import { logoPlateClass } from '@/utils/helpers/logo.helpers';

import { PriceRange } from '@/components/indicators/price-range/price-range.component';
import { PriceVerdict } from '@/components/indicators/price-verdict/price-verdict.component';
import { ProduceGrade } from '@/components/indicators/produce-grade/produce-grade.component';
import { DiscountCheck } from '@/components/indicators/discount-check/discount-check.component';
import { ReducedChip } from '@/components/indicators/reduced-chip/reduced-chip.component';
import { ShortDatedChip } from '@/components/indicators/short-dated-chip/short-dated-chip.component';
import { StoreAvailability } from '@/components/indicators/store-availability/store-availability.component';
import { ProduceGradeEnum } from '@smetka/shared-types';

import { OFFERS_SHOWN } from './product-card.constants';
import { productBadge, repeatsCategory } from './product-card.helpers';
import type { IProductCardProps } from './product-card.types';

// a product on the home page: its photos (a swipeable gallery when there
// are several), an product actions menu, the discount badge,
// the brand (logo and name, to its page; without one the subcategory) and the name (photos and name open
// the product page). With offers (deals): one row per chain, cheapest first,
// the first three, and "View more" opens every chain in a panel over the
// page (expanding in place stretched every card in the row). Without (the hero): the
// price and the market average, with no chain named: the hero slide is
// that chain's, so every price on it is from there.
// On a phone (below `sm`) the card is a grid: a small photo with the brand
// and name beside it, then the price rows across the whole card, so chain
// names and prices fit on one line; from `sm` up it stands upright. The
// body is `display: contents` on a phone so its parts join that grid.
export const ProductCard = ({ product, offers, currentCategoryId, footer }: IProductCardProps) => {
  const t = useTranslations('ProductCard');
  const locale = useLocale();
  const localName = useLocalName();

  const name = localName({ mk: product.name, en: product.nameEn });
  const brand = product.brand;
  // no brand (loose fruit, meat): its subcategory, plain text so it never reads as a maker
  const category = product.category;
  const categoryName = category && localName({ mk: category.name, en: category.nameEn, sq: category.nameSq });
  const categoryShown = categoryName && !repeatsCategory({ category, categoryName, name, currentCategoryId });
  const badge = productBadge(product);
  const images = product.imageUrls?.length ? product.imageUrls : product.imageUrl ? [product.imageUrl] : [];
  const rows = offers ?? [];
  const shownRows = rows.slice(0, OFFERS_SHOWN);
  const hiddenRows = rows.length - OFFERS_SHOWN;
  // no public page (My products' unreleased or photo-less products): nothing links to it
  const productHref = product.unlisted ? undefined : `/products/${product.goldProductId}`;
  const pathname = usePathname();
  const from = pathname === '/' ? 'home' : (pathname.split('/')[1]?.replace(/s$/, '') ?? 'other');
  const trackOpen = () => AnalyticsServices.track(AnalyticsEventEnum.OpenProduct, { from });

  // one chain's row: logo, name, flags, then the price (old price and the
  // store-availability pie beside it when the row has room, under it when not)
  const offerRow = (o: (typeof rows)[number], i: number) => (
      <li key={offerKey(o)} className="flex min-w-0 flex-wrap items-center gap-x-2 py-1.5 first:pt-0">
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
        <span className={`min-w-0 flex-1 truncate text-xs ${i === 0 && !isAsideOffer(o) ? 'font-medium text-ink-2' : 'text-slate'}`}>{o.chain.name}</span>
        {o.unconfirmed ? (
          <span
            className="shrink-0 text-[11px] text-slate"
            title={t('unconfirmedTitle', { stores: o.unconfirmed.stores, total: o.unconfirmed.stores30d })}
          >
            {t('unconfirmed', { stores: o.unconfirmed.stores, total: o.unconfirmed.stores30d })}
          </span>
        ) : null}
        {o.grade !== undefined || o.secondClass ? <ProduceGrade grade={o.grade ?? ProduceGradeEnum.Second} /> : null}
        {/* no month here: a narrow card has no room for it */}
        {o.shortDated ? <ShortDatedChip /> : null}
        {o.reduced ? <ReducedChip /> : null}
        {/* in a narrow card (two across on a phone) the old price goes under
            the new one, so the chain name keeps room */}
        {/* the price, with the store-availability pie under it, or before it
            on one line when the row has room */}
        <span className="ml-auto flex shrink-0 flex-col items-end gap-0.5 @[13rem]:flex-row-reverse @[13rem]:items-center @[13rem]:gap-2">
          <span className="flex flex-col-reverse items-end leading-tight @[13rem]:flex-row @[13rem]:items-baseline @[13rem]:gap-1.5">
            {o.discountCheck || o.regularPrice ? (
              <span className="text-[11px] text-slate line-through">
                {formatDenars(o.discountCheck?.claimedPrice ?? o.regularPrice ?? 0, locale)}
              </span>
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
        {/* its own line under the chain's name: a narrow card has no room beside it */}
        <DiscountCheck offer={o} className="basis-full pl-7" />
      </li>
  );

  return (
    <div className="flex h-full min-w-0 flex-col">
      <ProductActions cardHeader details={product} goldProductId={product.goldProductId} name={name} />
      <article className="group relative grid flex-1 grid-cols-[5.5rem_minmax(0,1fr)] grid-rows-[auto_auto_1fr] content-start gap-x-3 overflow-hidden rounded-card border border-line bg-surface p-3 transition-shadow hover:shadow-xl hover:shadow-ink/10 sm:flex sm:flex-col sm:gap-0 sm:p-0">
        <div className="relative row-span-3 self-start overflow-hidden sm:self-stretch rounded-control sm:rounded-none">
          <ImageGallery images={images} alt={name} href={productHref} onOpen={trackOpen} />
          {badge ? (
            <span
              title={t(badge.tone === 'promo' ? 'badgePromoTitle' : 'badgeSaverTitle', { pct: badge.pct })}
              className={`absolute top-3 left-3 rounded-chip px-2 py-0.5 text-xs font-semibold max-sm:top-1 max-sm:left-1 max-sm:px-1.5 max-sm:text-[11px] ${
                badge.tone === 'promo' ? 'bg-amber text-ink' : 'bg-teal text-paper'
              }`}
            >
              −{badge.pct}%
              {/* what the number is: a promotion, or under the market average;
                  the word is left out on a phone's small photo (the title keeps it) */}
              <span className="font-medium max-sm:sr-only"> {t(badge.tone === 'promo' ? 'badgePromo' : 'badgeSaver')}</span>
            </span>
          ) : null}
        </div>

        <div className="contents sm:flex sm:flex-1 sm:flex-col sm:gap-1.5 sm:px-3 sm:pt-2.5 sm:pb-3">
          <div className={`col-start-2 flex h-5 min-w-0 items-center text-xs font-medium text-slate max-sm:mb-1 max-sm:self-end max-sm:empty:hidden max-sm:pr-10`}>
            {productHref && product.packItemCount ? (
              <Link
                href={`${productHref}#pack-contents`}
                onClick={trackOpen}
                aria-label={t('viewContents', { name, count: product.packItemCount })}
                className="inline-flex min-w-0 items-center gap-1 rounded-chip bg-teal-soft px-2 py-1 font-semibold text-teal hover:underline focus-visible:outline-2 focus-visible:outline-teal"
              >
                <CubeIcon aria-hidden className="size-3.5 shrink-0" />
                <span className="truncate">{t('itemsInside', { count: product.packItemCount })}</span>
                <ChevronRightIcon aria-hidden className="size-3 shrink-0" />
              </Link>
            ) : brand ? (
              <Link
                href={`/brands/${brand.id}`}
                className="-my-1 flex min-w-0 items-center gap-1.5 py-1 hover:text-teal focus-visible:outline-2 focus-visible:outline-teal"
              >
                {brand.logoUrl ? (
                  // eslint-disable-next-line @next/next/no-img-element -- external and API-served images
                  <img
                    src={resolveAssetUrl(brand.logoUrl)}
                    alt=""
                    loading="lazy"
                    className={`size-4 shrink-0 rounded-sm object-contain p-px ${logoPlateClass(brand.logoOnDark)}`}
                  />
                ) : null}
                <span className="truncate">{localName({ mk: brand.name, en: brand.nameEn })}</span>
              </Link>
            ) : category && categoryShown ? (
              <Link
                href={categoryPath(category.department, category)}
                className="-my-1 min-w-0 truncate py-1 font-normal hover:text-teal focus-visible:outline-2 focus-visible:outline-teal"
              >
                {categoryName}
              </Link>
            ) : null}
          </div>
          <h3 className={`col-start-2 max-sm:self-start max-sm:pr-10 text-sm leading-5 font-medium text-foreground sm:min-h-10`} title={name}>
            {/* the whole two-line block is the link: a 40px tap target */}
            {productHref ? (
              <Link href={productHref} onClick={trackOpen} className="line-clamp-3 hover:text-teal sm:line-clamp-2 sm:min-h-10 focus-visible:outline-2 focus-visible:outline-teal">
                {name}
              </Link>
            ) : (
              <span className="line-clamp-3 sm:line-clamp-2 sm:min-h-10">{name}</span>
            )}
          </h3>
          {/* its line is kept, so the card doesn't grow when it arrives */}
          <div className="col-start-2 flex h-4 min-w-0 items-center max-sm:mt-1">
            <PriceVerdict productId={product.goldProductId} price={rows.find((o) => !isAsideOffer(o))?.price ?? product.price} />
          </div>

          {rows.length ? (
            <div className="col-span-2 mt-3 flex flex-col border-t border-line pt-2 sm:mt-auto sm:pt-2">
              <ul aria-label={t('pricesLabel')} className="@container flex flex-col divide-y divide-line">
                {shownRows.map(offerRow)}
              </ul>
              {hiddenRows > 0 ? (
                <Popover className="-mb-1">
                  <PopoverButton className="inline-flex w-fit items-center gap-1 py-1 text-xs font-medium text-teal hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-teal data-open:underline">
                    {t('viewMore', { count: hiddenRows })}
                    <ChevronDownIcon aria-hidden className="size-4 transition-transform in-data-open:rotate-180" />
                  </PopoverButton>
                  <PopoverPanel
                    anchor={{ to: 'bottom start', gap: 6, padding: 16 }}
                    className="z-50 w-72 max-w-[calc(100vw-2rem)] rounded-card border border-line bg-surface p-3 shadow-xl shadow-ink/15"
                  >
                    <p className="mb-2 line-clamp-1 text-xs font-medium text-slate" title={name}>
                      {t('allChains', { count: rows.length })} · {name}
                    </p>
                    <ul aria-label={t('pricesLabel')} className="@container flex max-h-80 flex-col divide-y divide-line overflow-y-auto">
                      {rows.map(offerRow)}
                    </ul>
                  </PopoverPanel>
                </Popover>
              ) : null}
            </div>
          ) : (
            <div className="col-start-2 mt-2 flex flex-col gap-1 sm:mt-auto">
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
        {footer ? (
          <div className="col-span-2 mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-line pt-2 sm:mt-0 sm:px-3 sm:py-2">
            {footer}
          </div>
        ) : null}
      </article>
    </div>
  );
};
