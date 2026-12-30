'use client';

import { ProductActions } from '@/components/buttons/product-actions/product-actions.component';
import { cheapestOffer, isAsideOffer, offerKey } from '@/utils/helpers/offer.helpers';
import { useLocale, useTranslations } from 'next-intl';

import { Link } from '@/i18n/navigation';
import { useLocalName } from '@/hooks/use-local-name/use-local-name.hook';
import { formatDay, formatLongDay } from '@/utils/helpers/date.helpers';
import { ArrowLeftIcon, ChevronRightIcon } from '@heroicons/react/20/solid';

import { useProductPageQuery } from '@/api/queries/landing/landing.queries';
import { ErrorHelpers } from '@/utils/helpers/error.helpers';
import { resolveAssetUrl } from '@/utils/helpers/asset-url.helpers';
import { formatDenars } from '@/utils/helpers/price.helpers';

import { PriceHistoryChart } from '@/components/charts/price-history-chart/price-history-chart.component';
import { ReportProblemButton } from '@/components/buttons/report-problem-button/report-problem-button.component';
import { PriceRange } from '@/components/indicators/price-range/price-range.component';
import { PriceVerdict } from '@/components/indicators/price-verdict/price-verdict.component';
import { ProduceGrade } from '@/components/indicators/produce-grade/produce-grade.component';
import { DiscountCheck } from '@/components/indicators/discount-check/discount-check.component';
import { ReducedChip } from '@/components/indicators/reduced-chip/reduced-chip.component';
import { ShortDatedChip } from '@/components/indicators/short-dated-chip/short-dated-chip.component';
import { StoreAvailability } from '@/components/indicators/store-availability/store-availability.component';
import { ProduceGradeEnum } from '@smetka/shared-types';
import { ManufacturerCard } from '@/components/cards/manufacturer-card/manufacturer-card.component';
import { SimilarProductRow } from '@/components/lists/similar-product-row/similar-product-row.component';
import { OnlineOfferList } from '@/components/lists/online-offer-list/online-offer-list.component';
import { PackContentsList } from '@/components/lists/pack-contents-list/pack-contents-list.component';
import { ImageGallery } from '@/components/carousels/image-gallery/image-gallery.component';
import { DietBadges } from '@/components/indicators/diet-badges/diet-badges.component';
import { Skeleton } from '@smetka/ui';
import { logoPlateClass } from '@/utils/helpers/logo.helpers';
import { formatSize } from '@/utils/helpers/size.helpers';

import { NUTRITION_ROWS } from './product-page.constants';
import { PRODUCT_LABEL_ENABLED } from '@/utils/constants/features.constants';
import type { IProductPageProps } from './product-page.types';
import { setBrands } from './product-page.helpers';

const SECTION_CLASS = 'rounded-card border border-line bg-surface p-5 sm:p-6';
const LABEL_CLASS = 'mb-2 text-xs font-medium tracking-wide text-slate uppercase';

// /products/[id]: photos on the left and the facts on the right (brand,
// name, the best price, every chain's price cheapest first, the price graph, then (when
// PRODUCT_LABEL_ENABLED) diet badges, ingredients, allergens, additives and
// nutrition), then the brand and its maker, then similar products (the
// same subcategory)
export const ProductPage = ({ goldProductId, initialData }: IProductPageProps) => {
  const t = useTranslations('ProductPage');
  const ta = useTranslations('Allergens');
  const locale = useLocale();
  const localName = useLocalName();
  const { data, isLoading, error, refetch } = useProductPageQuery(goldProductId, initialData);
  // an allergen the Allergens namespace doesn't know shows as the API's key
  const allergen = (key: string) =>
    ta.has(key as Parameters<typeof ta>[0]) ? ta(key as Parameters<typeof ta>[0]) : key.replace(/_/g, ' ');

  if (isLoading) {
    return (
      <section className="mx-auto grid w-full max-w-6xl gap-8 px-4 pt-6 pb-16 sm:px-6 md:grid-cols-2">
        <Skeleton className="aspect-square rounded-card" />
        <Skeleton className="h-96 rounded-card" />
      </section>
    );
  }
  // a failed refresh keeps the product that's already here
  if (!data) {
    const isMissing = ErrorHelpers.isMissing(error);
    return (
      <section className="mx-auto w-full max-w-6xl px-4 pt-6 pb-16 sm:px-6">
        <div className="flex flex-col items-start gap-3">
          <p className="text-slate">{t(isMissing ? 'unavailable' : 'loadError')}</p>
          {isMissing ? null : (
            <button
              type="button"
              onClick={() => void refetch()}
              className="rounded-chip border border-line bg-surface px-5 py-2 text-sm font-medium text-teal transition-colors hover:border-teal focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-teal"
            >
              {t('retry')}
            </button>
          )}
        </div>
      </section>
    );
  }

  const name = localName({ mk: data.name, en: data.nameEn });
  const brand = data.brand;
  // a set or pack names its linked parts' brands (Tikveš + Kožuvčanka), else its own
  const brands = setBrands(data);
  // "About the brand": one block per brand of a set's or pack's parts, else the product's own
  const aboutBrands = data.partBrands?.length ? data.partBrands : brand ? [brand] : [];
  const best = cheapestOffer(data.offers);
  // only unconfirmed or second-class prices: the first, said to be one, never "Cheapest at"
  const asideOnly = best ? undefined : data.offers[0];
  const d = data.dietary;
  const hasLabel = Boolean(data.ingredients || d?.allergens || d?.allergenTraces || d?.additives || data.nutrition);

  return (
    <section className="mx-auto w-full max-w-6xl px-4 pt-6 pb-16 sm:px-6">
      <nav aria-label={t('breadcrumb')} className="flex flex-wrap items-center gap-1 text-sm text-slate">
        <Link href="/" className="inline-flex items-center gap-1 hover:text-foreground">
          <ArrowLeftIcon aria-hidden className="size-4" />
          {t('home')}
        </Link>
        {data.department ? (
          <>
            <ChevronRightIcon aria-hidden className="size-4" />
            <span>{localName({ mk: data.department.name, en: data.department.nameEn, sq: data.department.nameSq })}</span>
          </>
        ) : null}
        {data.category ? (
          <>
            <ChevronRightIcon aria-hidden className="size-4" />
            <span>{localName({ mk: data.category.name, en: data.category.nameEn, sq: data.category.nameSq })}</span>
          </>
        ) : null}
      </nav>

      <div className="mt-6 grid items-start gap-8 md:grid-cols-2">
        <div className="md:sticky md:top-6">
          <ProductActions
            cardHeader
            goldProductId={data.goldProductId}
            name={name}
            details={{ name: data.name, nameEn: data.nameEn, imageUrl: data.imageUrls[0] }}
          />
          <div className="overflow-hidden rounded-card border border-line">
            <ImageGallery images={data.imageUrls} alts={data.imageAlts} alt={name} full />
          </div>
        </div>

        <div className="flex flex-col gap-5">
          <div>
            {brands.length ? (
              <div className="flex flex-wrap items-center gap-1.5">
                {brands.map((b) => (
                  <Link
                    key={b.id}
                    href={`/brands/${b.id}`}
                    className={`inline-flex max-w-full items-center gap-2 text-sm font-medium hover:text-teal focus-visible:outline-2 focus-visible:outline-teal ${
                      brands.length > 1
                        ? 'rounded-chip border border-line bg-surface px-2.5 py-1 text-ink-2 hover:border-teal'
                        : 'text-slate'
                    }`}
                  >
                    {b.logoUrl ? (
                      // eslint-disable-next-line @next/next/no-img-element -- external and API-served images
                      <img src={resolveAssetUrl(b.logoUrl)} alt="" className={`size-6 shrink-0 rounded-sm object-contain p-px ${logoPlateClass(b.logoOnDark)}`} />
                    ) : null}
                    <span className="truncate">{localName({ mk: b.name, en: b.nameEn })}</span>
                  </Link>
                ))}
              </div>
            ) : null}
            <h1 className="mt-1 text-2xl font-semibold tracking-tight sm:text-3xl">{name}</h1>
            {name !== data.name ? <p className="mt-1 text-sm text-slate">{data.name}</p> : null}
            {data.size || data.sizeLabel ? (
              <p className="mt-2 text-sm text-ink-2">{formatSize(data.size, locale) ?? data.sizeLabel}</p>
            ) : null}
          </div>

          {best ? (
            <div className="flex flex-wrap items-end gap-x-4 gap-y-1">
              <p className="text-3xl font-semibold text-foreground">{formatDenars(best.price, locale)}</p>
              {best.discountCheck || best.regularPrice ? (
                <p className="pb-1 text-sm text-slate line-through">
                  {formatDenars(best.discountCheck?.claimedPrice ?? best.regularPrice ?? 0, locale)}
                </p>
              ) : null}
              {best.discountPct && !best.discountCheck ? (
                <span className="mb-1 rounded-chip bg-amber px-2 py-0.5 text-xs font-semibold text-ink">−{best.discountPct}%</span>
              ) : null}
              <PriceVerdict asBadge productId={data.goldProductId} price={best.price} />
              <p className="w-full text-sm text-slate">
                {t.rich('cheapestAt', { chain: best.chain.name, b: (chunks) => <span className="font-medium text-ink-2">{chunks}</span> })}
                {best.availability && best.availability.stores < best.availability.of ? ` · ${t('atStores', best.availability)}` : ''}
                {data.marketPrice && data.offers.length > 1 ? ` · ${t('average', { price: formatDenars(data.marketPrice, locale) })}` : ''}
              </p>
            </div>
          ) : asideOnly ? (
            <div>
              <p className="text-3xl font-semibold text-slate">{formatDenars(asideOnly.price, locale)}</p>
              <p className="mt-1 text-sm text-slate">
                <span className="font-medium text-ink-2">{asideOnly.chain.name}</span>
                {' · '}
                {asideOnly.unconfirmed
                  ? t('unconfirmed', { stores: asideOnly.unconfirmed.stores, total: asideOnly.unconfirmed.stores30d })
                  : asideOnly.shortDated
                    ? t('shortDated')
                    : asideOnly.reduced
                      ? t('reduced')
                      : t('secondClass')}
              </p>
            </div>
          ) : (
            <p className="text-sm text-slate">{t('notPriced')}</p>
          )}

          {/* every chain's price, cheapest first, beside the photo; the
              cheapest row is a tinted card, the rest say how much more */}
          {data.offers.length ? (
            <div className={SECTION_CLASS}>
              <h2 className="text-lg font-semibold tracking-tight">{t('pricesTitle')}</h2>
              <p className="mt-1 text-sm text-slate">
                {data.day ? t('pricesSubtitleDay', { day: formatDay(data.day, locale) }) : t('pricesSubtitle')}
              </p>
              <ul className="mt-4 flex flex-col">
                {data.offers.map((o, i) => {
                  const aside = isAsideOffer(o);
                  // the old price the shop names; DiscountCheck says what it really was
                  const oldPrice = o.discountCheck?.claimedPrice ?? o.regularPrice;
                  const top = i === 0 && !aside;
                  const more = best && !top && !aside && o.price > best.price ? o.price - best.price : 0;
                  return (
                    <li
                      key={offerKey(o)}
                      className={`flex items-center gap-3 ${
                        top
                          ? 'mb-2 rounded-card border-2 border-teal bg-teal-soft px-3 py-3 shadow-sm'
                          : 'border-t border-line px-3 py-2.5 first:border-t-0'
                      }`}
                    >
                      {/* the chain: logo and name link to its page; under the
                          name, store availability (a popover, so outside the link) */}
                      <Link href={`/chains/${o.chain.slug}`} tabIndex={-1} aria-hidden className="shrink-0">
                        {o.chain.logoUrl ? (
                          // eslint-disable-next-line @next/next/no-img-element -- external and API-served images, no next/image loader
                          <img
                            src={resolveAssetUrl(o.chain.logoUrl)}
                            alt=""
                            className={`${top ? 'size-10' : 'size-8'} rounded-control border border-line object-contain p-0.5 ${logoPlateClass(o.chain.logoOnDark)}`}
                          />
                        ) : (
                          <span className={`block ${top ? 'size-10' : 'size-8'}`} />
                        )}
                      </Link>
                      <span className="flex min-w-0 flex-col items-start">
                        {top && data.offers.length > 1 ? (
                          <span className="max-w-full truncate text-xs font-semibold tracking-wide text-teal uppercase">{t('cheapest')}</span>
                        ) : null}
                        <Link
                          href={`/chains/${o.chain.slug}`}
                          className={`max-w-full truncate rounded-control hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-teal ${
                            top ? 'font-semibold text-foreground' : 'text-sm text-ink-2'
                          }`}
                        >
                          {o.chain.name}
                        </Link>
                        <DiscountCheck offer={o} />
                        {o.unconfirmed ? (
                          <span className="text-xs text-slate">
                            {t('unconfirmed', { stores: o.unconfirmed.stores, total: o.unconfirmed.stores30d })}
                          </span>
                        ) : null}
                        {o.grade !== undefined || o.secondClass ? (
                          <span className="flex items-center gap-1.5 text-xs text-slate">
                            <ProduceGrade grade={o.grade ?? ProduceGradeEnum.Second} />
                            {o.secondClass ? t('secondClass') : null}
                          </span>
                        ) : null}
                        {o.shortDated ? (
                          <span className="flex flex-wrap items-center gap-x-1.5 text-xs text-slate">
                            <ShortDatedChip until={o.shortDated.until} />
                            {t('neverCheapest')}
                          </span>
                        ) : null}
                        {o.reduced ? (
                          <span className="flex flex-wrap items-center gap-x-1.5 text-xs text-slate">
                            <ReducedChip />
                            {o.shortDated ? null : t('neverCheapest')}
                          </span>
                        ) : null}
                        {o.listDate ? (
                          <span className="text-xs text-slate" title={t('oldListHint', { chain: o.chain.name })}>
                            {t('oldList', { day: formatLongDay(o.listDate, locale) })}
                          </span>
                        ) : null}
                        {o.availability && !o.unconfirmed ? (
                          <StoreAvailability
                            availability={o.availability}
                            stores={{ goldProductId: data.goldProductId, offer: o }}
                            withLabel
                            className="mt-0.5"
                          />
                        ) : null}
                      </span>
                      {/* the price alone on top; under it the discount and old
                          price, how far above the cheapest, the price-spread bars */}
                      <span className="ml-auto flex shrink-0 flex-col items-end gap-0.5">
                        <span
                          className={`tabular-nums ${
                            top ? 'text-xl font-bold text-teal' : aside ? 'text-sm text-slate' : 'text-sm font-medium text-foreground'
                          }`}
                        >
                          {formatDenars(o.price, locale)}
                        </span>
                        {o.discountPct || oldPrice || more || (o.priceRange && !o.unconfirmed) ? (
                          <span className="flex items-center gap-2">
                            {o.discountPct && !o.discountCheck ? (
                              <span className="rounded-chip bg-amber px-1.5 py-0.5 text-xs font-semibold text-ink">−{o.discountPct}%</span>
                            ) : null}
                            {oldPrice ? (
                              <span className="text-xs text-slate tabular-nums line-through">{formatDenars(oldPrice, locale)}</span>
                            ) : null}
                            {more ? <span className="text-xs text-slate tabular-nums">+{formatDenars(more, locale)}</span> : null}
                            {o.priceRange && !o.unconfirmed ? <PriceRange priceRange={o.priceRange} /> : null}
                          </span>
                        ) : null}
                      </span>
                    </li>
                  );
                })}
              </ul>
            </div>
          ) : null}

          <PriceHistoryChart key={data.goldProductId} goldProductId={data.goldProductId} sectionClassName={SECTION_CLASS} />

          {data.onlineOffers?.length ? <OnlineOfferList offers={data.onlineOffers} sectionClassName={SECTION_CLASS} /> : null}

          <PackContentsList
            items={data.packContents}
            setKind={data.setKind}
            inPacks={data.inPacks}
            sectionClassName={SECTION_CLASS}
            labelClassName={LABEL_CLASS}
          />

          {PRODUCT_LABEL_ENABLED && d ? <DietBadges dietary={d} /> : null}

          {/* ingredients, allergens, nutrition: off until PRODUCT_LABEL_ENABLED */}
          {PRODUCT_LABEL_ENABLED ? (
          <div className={SECTION_CLASS}>
            {hasLabel ? (
              <div className="flex flex-col gap-5">
                {data.ingredients ? (
                  <div>
                    <h2 className={LABEL_CLASS}>{t('ingredients')}</h2>
                    <p className="text-sm leading-6 text-ink-2">{data.ingredients.text}</p>
                  </div>
                ) : null}
                {d?.allergens || d?.allergenTraces ? (
                  <div>
                    <h2 className={LABEL_CLASS}>{t('allergens')}</h2>
                    <ul className="flex flex-wrap gap-1.5">
                      {(d.allergens ?? []).map((a) => (
                        <li key={a} className="rounded-chip bg-amber-soft px-2.5 py-0.5 text-xs font-semibold text-amber">
                          {allergen(a)}
                        </li>
                      ))}
                      {(d.allergenTraces ?? []).map((a) => (
                        <li key={`trace-${a}`} className="rounded-chip border border-line px-2.5 py-0.5 text-xs text-ink-2">
                          {t('mayContain', { allergen: allergen(a).toLowerCase() })}
                        </li>
                      ))}
                    </ul>
                    {!d.allergensComplete ? (
                      <p className="mt-2 text-xs text-slate">{t('allergensIncomplete')}</p>
                    ) : null}
                  </div>
                ) : null}
                {d?.additives ? (
                  <div>
                    <h2 className={LABEL_CLASS}>{t('additives')}</h2>
                    <ul className="flex flex-wrap gap-1.5">
                      {d.additives.map((e) => (
                        <li key={e} className="rounded-chip border border-line px-2.5 py-0.5 font-mono text-xs text-ink-2">
                          {e}
                        </li>
                      ))}
                    </ul>
                  </div>
                ) : null}
                {data.nutrition ? (
                  <div>
                    <h2 className={LABEL_CLASS}>{t('nutrition')}</h2>
                    <table className="w-full text-sm">
                      <tbody className="divide-y divide-line">
                        {NUTRITION_ROWS.filter((r) => data.nutrition?.[r.key] !== undefined).map((r) => (
                          <tr key={r.key}>
                            <th scope="row" className={`py-1.5 text-left font-normal text-ink-2 ${r.indent ? 'pl-4 text-slate' : ''}`}>
                              {t(`nutrient.${r.key}`)}
                            </th>
                            <td className="py-1.5 text-right tabular-nums text-foreground">
                              {data.nutrition?.[r.key]} {r.unit}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                ) : null}
                {data.dataCredit ? <p className="text-xs text-slate">{t('source', { credit: data.dataCredit })}</p> : null}
              </div>
            ) : (
              <p className="text-sm text-slate">{t('noLabel')}</p>
            )}
          </div>
          ) : null}
        </div>
      </div>

      {aboutBrands.map((b, i) => {
        const bName = localName({ mk: b.name, en: b.nameEn });
        const bDescription = b.description
          ? localName({ mk: b.descriptionMk || b.description, en: b.description, sq: b.descriptionSq })
          : undefined;
        return (
          <div key={b.id} className={`${i === 0 ? 'mt-10' : 'mt-4'} grid gap-4 md:grid-cols-[1fr_20rem]`}>
            <div className={SECTION_CLASS}>
              <h2 className={LABEL_CLASS}>{t('aboutBrand')}</h2>
              <div className="flex items-start gap-4">
                <span className={`flex size-16 shrink-0 items-center justify-center rounded-card border border-line p-2 ${logoPlateClass(b.logoOnDark)}`}>
                  {b.logoUrl ? (
                    // eslint-disable-next-line @next/next/no-img-element -- external and API-served images, no next/image loader
                    <img src={resolveAssetUrl(b.logoUrl)} alt="" className="max-h-full max-w-full object-contain" />
                  ) : (
                    <span aria-hidden className="text-2xl font-semibold text-ink">
                      {bName.charAt(0)}
                    </span>
                  )}
                </span>
                <div className="min-w-0">
                  <p className="font-semibold text-foreground">{bName}</p>
                  {bDescription ? <p className="mt-1 text-sm leading-6 text-ink-2">{bDescription}</p> : null}
                  <Link href={`/brands/${b.id}`} className="mt-2 inline-flex items-center gap-1 text-sm font-medium text-teal hover:underline">
                    {t('allBrandProducts', { brand: bName })}
                    <ChevronRightIcon aria-hidden className="size-4" />
                  </Link>
                </div>
              </div>
            </div>
            {b.manufacturer || b.distributor ? (
              <div className="flex flex-col gap-4">
                {b.manufacturer ? <ManufacturerCard currentBrandId={b.id} manufacturer={b.manufacturer} linked={!b.privateLabelChain} /> : null}
                {b.distributor ? (
                  <ManufacturerCard currentBrandId={b.id} manufacturer={b.distributor} asDistributor linked={!b.privateLabelChain} />
                ) : null}
              </div>
            ) : null}
          </div>
        );
      })}

      {data.category ? (
        <SimilarProductRow
          goldProductId={data.goldProductId}
          categoryId={data.category.id}
          categoryName={localName({ mk: data.category.name, en: data.category.nameEn, sq: data.category.nameSq })}
        />
      ) : null}

      <div className="mt-8 flex flex-wrap items-center justify-end gap-x-2 gap-y-1 text-sm text-slate">
        <span>{t('spottedProblem')}</span>
        <ReportProblemButton
          target="product"
          id={data.goldProductId}
          name={name}
          chains={[...new Map(data.offers.map((o) => [o.chain.id, o.chain])).values()]}
          className="font-medium text-ink-2 underline-offset-2 hover:underline"
        />
      </div>
    </section>
  );
};
