'use client';

import { isAsideOffer, offerKey } from '@/utils/helpers/offer.helpers';
import Link from 'next/link';
import { ArrowLeftIcon, ChevronRightIcon } from '@heroicons/react/20/solid';

import { useProductPageQuery } from '@/api/queries/landing/landing.queries';
import { resolveAssetUrl } from '@/utils/helpers/asset-url.helpers';
import { formatDenars } from '@/utils/helpers/price.helpers';

import { FollowButton } from '@/components/buttons/follow-button/follow-button.component';
import { ManufacturerCard } from '@/components/cards/manufacturer-card/manufacturer-card.component';
import { ImageGallery } from '@/components/carousels/image-gallery/image-gallery.component';
import { allergenLabel } from '@/components/indicators/diet-badges/diet-badges.helpers';
import { DietBadges } from '@/components/indicators/diet-badges/diet-badges.component';
import { Skeleton } from '@/components/indicators/skeleton/skeleton.component';
import { logoPlateClass } from '@/utils/helpers/logo.helpers';

import { NUTRITION_ROWS } from './product-page.constants';
import type { IProductPageProps } from './product-page.types';

const SECTION_CLASS = 'rounded-card border border-line bg-surface p-5 sm:p-6';
const LABEL_CLASS = 'mb-2 text-xs font-medium tracking-wide text-slate uppercase';

// /products/[id]: photos on the left and the facts on the right (brand,
// name, the best price, diet badges, ingredients, allergens, additives,
// nutrition), then the brand and its maker, then every chain's price,
// cheapest first
export const ProductPage = ({ goldProductId, initialData }: IProductPageProps) => {
  const { data, isLoading, isError } = useProductPageQuery(goldProductId, initialData);

  if (isLoading) {
    return (
      <section className="mx-auto grid w-full max-w-6xl gap-8 px-4 pt-6 pb-16 sm:px-6 md:grid-cols-2">
        <Skeleton className="aspect-square rounded-card" />
        <Skeleton className="h-96 rounded-card" />
      </section>
    );
  }
  if (isError || !data) {
    return (
      <section className="mx-auto w-full max-w-6xl px-4 pt-6 pb-16 sm:px-6">
        <p className="text-slate">This product isn&apos;t available.</p>
      </section>
    );
  }

  const name = data.nameEn ?? data.name;
  const brand = data.brand;
  const brandName = brand ? (brand.nameEn ?? brand.name) : undefined;
  const best = data.offers.find((o) => !isAsideOffer(o)) ?? data.offers[0];
  const d = data.dietary;
  const hasLabel = Boolean(data.ingredients || d?.allergens || d?.allergenTraces || d?.additives || data.nutrition);

  return (
    <section className="mx-auto w-full max-w-6xl px-4 pt-6 pb-16 sm:px-6">
      <nav aria-label="Breadcrumb" className="flex flex-wrap items-center gap-1 text-sm text-slate">
        <Link href="/" className="inline-flex items-center gap-1 hover:text-foreground">
          <ArrowLeftIcon aria-hidden className="size-4" />
          Home
        </Link>
        {data.department ? (
          <>
            <ChevronRightIcon aria-hidden className="size-4" />
            <span>{data.department.nameEn ?? data.department.name}</span>
          </>
        ) : null}
        {data.category ? (
          <>
            <ChevronRightIcon aria-hidden className="size-4" />
            <span>{data.category.nameEn ?? data.category.name}</span>
          </>
        ) : null}
      </nav>

      <div className="mt-4 grid items-start gap-8 md:grid-cols-2">
        <div className="relative overflow-hidden rounded-card border border-line md:sticky md:top-6">
          <ImageGallery images={data.imageUrls} alt={name} full />
          <FollowButton goldProductId={data.goldProductId} name={name} className="absolute top-3 right-3 z-10" />
        </div>

        <div className="flex flex-col gap-5">
          <div>
            {brand ? (
              <Link
                href={`/brands/${brand.id}`}
                className="inline-flex items-center gap-2 text-sm font-medium text-slate hover:text-teal"
              >
                {brand.logoUrl ? (
                  // eslint-disable-next-line @next/next/no-img-element -- external and API-served images, no next/image loader
                  <img src={resolveAssetUrl(brand.logoUrl)} alt="" className={`size-6 rounded-sm object-contain p-px ${logoPlateClass(brand.logoOnDark)}`} />
                ) : null}
                {brandName}
              </Link>
            ) : null}
            <h1 className="mt-1 text-2xl font-semibold tracking-tight sm:text-3xl">{name}</h1>
            {data.nameEn && data.nameEn !== data.name ? <p className="mt-1 text-sm text-slate">{data.name}</p> : null}
            {data.sizeLabel ? <p className="mt-2 text-sm text-ink-2">{data.sizeLabel}</p> : null}
          </div>

          {best ? (
            <div className="flex flex-wrap items-end gap-x-4 gap-y-1">
              <p className="text-3xl font-semibold text-foreground">{formatDenars(best.price)}</p>
              {best.regularPrice ? (
                <p className="pb-1 text-sm text-slate line-through">{formatDenars(best.regularPrice)}</p>
              ) : null}
              {best.discountPct ? (
                <span className="mb-1 rounded-chip bg-amber px-2 py-0.5 text-xs font-semibold text-ink">−{best.discountPct}%</span>
              ) : null}
              <p className="w-full text-sm text-slate">
                Cheapest at <span className="font-medium text-ink-2">{best.chain.name}</span>
                {data.marketPrice && data.offers.length > 1 ? ` · average ${formatDenars(data.marketPrice)}` : ''}
              </p>
            </div>
          ) : (
            <p className="text-sm text-slate">Not priced today.</p>
          )}

          {d ? <DietBadges dietary={d} /> : null}

          <div className={SECTION_CLASS}>
            {hasLabel ? (
              <div className="flex flex-col gap-5">
                {data.ingredients ? (
                  <div>
                    <h2 className={LABEL_CLASS}>Ingredients</h2>
                    <p className="text-sm leading-6 text-ink-2">{data.ingredients.text}</p>
                  </div>
                ) : null}
                {d?.allergens || d?.allergenTraces ? (
                  <div>
                    <h2 className={LABEL_CLASS}>Allergens</h2>
                    <ul className="flex flex-wrap gap-1.5">
                      {(d.allergens ?? []).map((a) => (
                        <li key={a} className="rounded-chip bg-amber-soft px-2.5 py-0.5 text-xs font-semibold text-amber">
                          {allergenLabel(a)}
                        </li>
                      ))}
                      {(d.allergenTraces ?? []).map((a) => (
                        <li key={`trace-${a}`} className="rounded-chip border border-line px-2.5 py-0.5 text-xs text-ink-2">
                          May contain {allergenLabel(a).toLowerCase()}
                        </li>
                      ))}
                    </ul>
                    {!d.allergensComplete ? (
                      <p className="mt-2 text-xs text-slate">Check the pack: this list may not be complete.</p>
                    ) : null}
                  </div>
                ) : null}
                {d?.additives ? (
                  <div>
                    <h2 className={LABEL_CLASS}>Additives and emulsifiers</h2>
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
                    <h2 className={LABEL_CLASS}>Nutrition per 100 g/ml</h2>
                    <table className="w-full text-sm">
                      <tbody className="divide-y divide-line">
                        {NUTRITION_ROWS.filter((r) => data.nutrition?.[r.key] !== undefined).map((r) => (
                          <tr key={r.key}>
                            <th scope="row" className={`py-1.5 text-left font-normal text-ink-2 ${r.indent ? 'pl-4 text-slate' : ''}`}>
                              {r.label}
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
                {data.dataCredit ? <p className="text-xs text-slate">Source: {data.dataCredit}</p> : null}
              </div>
            ) : (
              <p className="text-sm text-slate">No ingredient data for this product yet.</p>
            )}
          </div>
        </div>
      </div>

      {brand ? (
        <div className="mt-10 grid gap-4 md:grid-cols-[1fr_20rem]">
          <div className={SECTION_CLASS}>
            <h2 className={LABEL_CLASS}>About the brand</h2>
            <div className="flex items-start gap-4">
              <span className={`flex size-16 shrink-0 items-center justify-center rounded-card border border-line p-2 ${logoPlateClass(brand.logoOnDark)}`}>
                {brand.logoUrl ? (
                  // eslint-disable-next-line @next/next/no-img-element -- external and API-served images, no next/image loader
                  <img src={resolveAssetUrl(brand.logoUrl)} alt="" className="max-h-full max-w-full object-contain" />
                ) : (
                  <span aria-hidden className="text-2xl font-semibold text-ink">
                    {brandName?.charAt(0)}
                  </span>
                )}
              </span>
              <div className="min-w-0">
                <p className="font-semibold text-foreground">{brandName}</p>
                {brand.description ? <p className="mt-1 text-sm leading-6 text-ink-2">{brand.description}</p> : null}
                <Link href={`/brands/${brand.id}`} className="mt-2 inline-flex items-center gap-1 text-sm font-medium text-teal hover:underline">
                  All {brandName} products
                  <ChevronRightIcon aria-hidden className="size-4" />
                </Link>
              </div>
            </div>
          </div>
          {brand.manufacturer ? <ManufacturerCard manufacturer={brand.manufacturer} /> : null}
        </div>
      ) : null}

      {data.offers.length ? (
        <div className={`mt-10 ${SECTION_CLASS}`}>
          <h2 className="text-xl font-semibold tracking-tight">Prices by chain</h2>
          <p className="mt-1 text-sm text-slate">
            Cheapest first{data.day ? `, ${new Date(data.day).toLocaleDateString('en-GB', { day: 'numeric', month: 'long' })}` : ''}. Each
            price is the median across the chain&apos;s stores.
          </p>
          <ul className="mt-4 divide-y divide-line">
            {data.offers.map((o, i) => (
              <li key={offerKey(o)} className={`flex items-center gap-3 py-3 ${i === 0 && !isAsideOffer(o) ? 'text-teal' : ''}`}>
                <Link href={`/chains/${o.chain.slug}`} className="flex min-w-0 items-center gap-3 rounded-control hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-teal">
                  {o.chain.logoUrl ? (
                    // eslint-disable-next-line @next/next/no-img-element -- external and API-served images, no next/image loader
                    <img
                      src={resolveAssetUrl(o.chain.logoUrl)}
                      alt=""
                      className={`size-8 shrink-0 rounded-control border border-line object-contain p-0.5 ${logoPlateClass(o.chain.logoOnDark)}`}
                    />
                  ) : (
                    <span aria-hidden className="size-8 shrink-0" />
                  )}
                  <span className="flex min-w-0 flex-col">
                    <span className={`truncate text-sm ${i === 0 && !isAsideOffer(o) ? 'font-semibold' : 'text-ink-2'}`}>{o.chain.name}</span>
                    {o.unconfirmed ? (
                      <span className="text-xs text-slate">
                        Only at {o.unconfirmed.stores} of the {o.unconfirmed.stores30d} stores that had it this month; not
                        counted as cheapest
                      </span>
                    ) : null}
                    {o.secondClass ? (
                      <span className="text-xs text-slate">
                        <span className="rounded-chip border border-line px-1.5 py-px font-medium text-ink-2">2nd class</span> the
                        chain&apos;s lower-grade produce; not counted as cheapest
                      </span>
                    ) : null}
                  </span>
                </Link>
                {i === 0 && !isAsideOffer(o) && data.offers.length > 1 ? (
                  <span className="rounded-chip bg-teal-soft px-2 py-0.5 text-xs font-medium text-teal">Cheapest</span>
                ) : null}
                <span className="ml-auto flex shrink-0 items-baseline gap-2">
                  {o.discountPct ? (
                    <span className="rounded-chip bg-amber px-2 py-0.5 text-xs font-semibold text-ink">−{o.discountPct}%</span>
                  ) : null}
                  {o.regularPrice ? <span className="text-xs text-slate line-through">{formatDenars(o.regularPrice)}</span> : null}
                  <span
                    className={`tabular-nums ${
                      i === 0 && !isAsideOffer(o) ? 'text-lg font-semibold' : isAsideOffer(o) ? 'text-sm text-slate' : 'text-sm font-medium text-foreground'
                    }`}
                  >
                    {formatDenars(o.price)}
                  </span>
                </span>
              </li>
            ))}
          </ul>
        </div>
      ) : null}
    </section>
  );
};
