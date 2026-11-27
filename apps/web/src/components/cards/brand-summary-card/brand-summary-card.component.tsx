'use client';

import { useTranslations } from 'next-intl';
import { ArrowRightIcon } from '@heroicons/react/16/solid';

import { Link } from '@/i18n/navigation';
import { useLocalName } from '@/hooks/use-local-name/use-local-name.hook';
import { resolveAssetUrl } from '@/utils/helpers/asset-url.helpers';
import { logoPlateClass } from '@/utils/helpers/logo.helpers';

import type { IBrandSummaryCardProps } from './brand-summary-card.types';

// the home page's brand section, left side: logo, name, maker, a short
// description, how many products, and a link to the brand's page
export const BrandSummaryCard = ({ page, className = '' }: IBrandSummaryCardProps) => {
  const t = useTranslations('BrandPage');
  const ts = useTranslations('BrandSpotlight');
  const localName = useLocalName();

  const { brand } = page;
  const name = localName({ mk: brand.name, en: brand.nameEn });
  const maker = brand.manufacturer ? localName({ mk: brand.manufacturer.name, en: brand.manufacturer.nameEn }) : undefined;
  const description = brand.description
    ? localName({ mk: brand.descriptionMk || brand.description, en: brand.description, sq: brand.descriptionSq })
    : undefined;

  return (
    <div className={`flex flex-col gap-4 rounded-card border border-line bg-surface p-5 ${className}`}>
      <span className={`flex size-20 items-center justify-center rounded-card border border-line p-2.5 ${logoPlateClass(brand.logoOnDark)}`}>
        {brand.logoUrl ? (
          // eslint-disable-next-line @next/next/no-img-element -- external and API-served images, no next/image loader
          <img src={resolveAssetUrl(brand.logoUrl)} alt={t('logoAlt', { brand: name })} className="max-h-full max-w-full object-contain" />
        ) : (
          <span aria-hidden className="text-2xl font-semibold text-ink">
            {name.charAt(0)}
          </span>
        )}
      </span>
      <div>
        <h3 className="text-xl font-semibold tracking-tight">{name}</h3>
        {maker && maker !== name ? <p className="mt-0.5 text-sm text-slate">{ts('by', { maker })}</p> : null}
      </div>
      {description ? <p className="line-clamp-5 text-sm leading-6 text-ink-2">{description}</p> : null}
      <p className="text-sm text-slate">{t('productCount', { count: page.productCount })}</p>
      <Link
        href={`/brands/${brand.id}`}
        className="mt-auto -mb-1 inline-flex items-center gap-1 py-1 text-sm font-medium text-teal hover:underline"
      >
        {t('products', { brand: name })}
        <ArrowRightIcon aria-hidden className="size-4" />
      </Link>
    </div>
  );
};
