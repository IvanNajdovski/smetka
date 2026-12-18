'use client';

import { ProductActions } from '@/components/buttons/product-actions/product-actions.component';
import { useLocale, useTranslations } from 'next-intl';
import { ArrowRightIcon } from '@heroicons/react/16/solid';

import { Link } from '@/i18n/navigation';
import { useLocalName } from '@/hooks/use-local-name/use-local-name.hook';
import { resolveAssetUrl } from '@/utils/helpers/asset-url.helpers';
import { logoPlateClass } from '@/utils/helpers/logo.helpers';
import { formatDenars } from '@/utils/helpers/price.helpers';

import type { IBrandDirectoryCardProps } from './brand-directory-card.types';

// one brand on /brands (two to a row on wide screens): logo, name, maker,
// product and chain counts, a link to its page, and a few of its most
// widely sold products with the lowest price any chain has them at
export const BrandDirectoryCard = ({ brand }: IBrandDirectoryCardProps) => {
  const t = useTranslations('BrandDirectory');
  const locale = useLocale();
  const localName = useLocalName();
  const name = localName({ mk: brand.name, en: brand.nameEn });
  // an API from before the products were added sends none
  const products = brand.products ?? [];
  const maker = brand.manufacturer
    ? localName({ mk: brand.manufacturer.name, en: brand.manufacturer.nameEn })
    : undefined;
  const facts = [
    t('products', { count: brand.productCount }),
    brand.chainCount ? t('chains', { count: brand.chainCount }) : null,
  ].filter(Boolean);

  return (
    <article className="flex h-full min-w-0 flex-col gap-4 rounded-card border border-line bg-surface p-4 sm:p-5">
      <div className="flex items-center gap-4">
        <Link
          href={`/brands/${brand.id}`}
          aria-label={t('brandLink', { brand: name })}
          className={`flex h-16 w-24 shrink-0 items-center justify-center overflow-hidden rounded-card border border-line p-2 ${logoPlateClass(brand.logoOnDark)} focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-teal`}
        >
          {brand.logoUrl ? (
            // eslint-disable-next-line @next/next/no-img-element -- external and API-served images, no next/image loader
            <img
              src={resolveAssetUrl(brand.logoUrl)}
              alt=""
              className="max-h-full max-w-full object-contain"
              loading="lazy"
            />
          ) : (
            <span aria-hidden className="text-2xl font-semibold text-ink">
              {name.charAt(0)}
            </span>
          )}
        </Link>
        <div className="min-w-0 flex-1">
          <h2 className="truncate text-lg font-semibold tracking-tight">
            <Link href={`/brands/${brand.id}`} className="hover:underline">
              {name}
            </Link>
          </h2>
          {maker && maker !== name ? <p className="truncate text-sm text-ink-2">{t('by', { maker })}</p> : null}
          <p className="text-sm text-slate">{facts.join(' · ')}</p>
        </div>
      </div>

      {products.length ? (
        <ul className="grid grid-cols-2 gap-2 sm:grid-cols-4">
          {products.map((p) => {
            const productName = localName({ mk: p.name, en: p.nameEn });
            return (
              <li key={p.goldProductId} className="relative min-w-0">
                <Link
                  href={`/products/${p.goldProductId}`}
                  className="group flex h-full flex-col gap-1.5 rounded-control p-1 focus-visible:outline-2 focus-visible:outline-teal"
                >
                  <span className="flex aspect-square items-center justify-center overflow-hidden rounded-control bg-photo">
                    {/* eslint-disable-next-line @next/next/no-img-element -- external and API-served images, no next/image loader */}
                    <img
                      src={resolveAssetUrl(p.imageUrl)}
                      alt=""
                      className="max-h-full max-w-full object-contain mix-blend-multiply"
                      loading="lazy"
                    />
                  </span>
                  <span className="line-clamp-2 text-xs leading-4 text-foreground group-hover:underline">
                    {productName}
                  </span>
                  {p.minPrice !== undefined ? (
                    <span className="mt-auto text-xs font-semibold text-foreground">
                      {t('from', { price: formatDenars(p.minPrice, locale) })}
                    </span>
                  ) : null}
                </Link>
                <div className="absolute top-1 right-1">
                  <ProductActions details={p} goldProductId={p.goldProductId} name={productName} />
                </div>
              </li>
            );
          })}
        </ul>
      ) : null}

      <Link
        href={`/brands/${brand.id}`}
        className="mt-auto inline-flex items-center gap-1 self-start py-1 text-sm font-medium text-teal hover:underline"
      >
        {t('allProducts', { brand: name })}
        <ArrowRightIcon aria-hidden className="size-4" />
      </Link>
    </article>
  );
};
