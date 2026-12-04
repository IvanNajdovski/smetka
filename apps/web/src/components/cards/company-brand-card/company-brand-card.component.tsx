'use client';

import { useTranslations } from 'next-intl';

import { Link } from '@/i18n/navigation';
import { useLocalName } from '@/hooks/use-local-name/use-local-name.hook';
import { resolveAssetUrl } from '@/utils/helpers/asset-url.helpers';
import { logoPlateClass } from '@/utils/helpers/logo.helpers';

import type { ICompanyBrandCardProps } from './company-brand-card.types';

// one brand on the company page: logo, name and product count, the whole
// card a link to the brand page
export const CompanyBrandCard = ({ brand }: ICompanyBrandCardProps) => {
  const t = useTranslations('CompanyPage');
  const tb = useTranslations('BrandPage');
  const localName = useLocalName();

  const name = localName({ mk: brand.name, en: brand.nameEn });

  return (
    <Link
      href={`/brands/${brand.id}`}
      className="flex min-w-0 items-center gap-3 rounded-card border border-line bg-surface p-3 transition-shadow hover:shadow-md focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-teal"
    >
      <span className={`flex size-12 shrink-0 items-center justify-center rounded-control border border-line p-1.5 ${logoPlateClass(brand.logoOnDark)}`}>
        {brand.logoUrl ? (
          // eslint-disable-next-line @next/next/no-img-element -- external and API-served images, no next/image loader
          <img src={resolveAssetUrl(brand.logoUrl)} alt={tb('logoAlt', { brand: name })} className="max-h-full max-w-full object-contain" />
        ) : (
          <span aria-hidden className="text-lg font-semibold text-ink">
            {name.charAt(0)}
          </span>
        )}
      </span>
      <span className="min-w-0">
        <span className="block truncate font-semibold text-foreground">{name}</span>
        <span className="block text-xs text-slate">{t('brandProducts', { count: brand.productCount })}</span>
      </span>
    </Link>
  );
};
