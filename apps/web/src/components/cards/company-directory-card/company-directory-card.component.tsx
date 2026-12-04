'use client';

import { BuildingOffice2Icon } from '@heroicons/react/20/solid';
import { useLocale, useTranslations } from 'next-intl';

import { Link } from '@/i18n/navigation';
import { useLocalName } from '@/hooks/use-local-name/use-local-name.hook';
import { resolveAssetUrl } from '@/utils/helpers/asset-url.helpers';
import { countryName } from '@/utils/helpers/country.helpers';
import { logoPlateClass } from '@/utils/helpers/logo.helpers';

import type { ICompanyDirectoryCardProps } from './company-directory-card.types';

// one company on /companies: logo (or an icon), name, kind and country, its
// brand and product counts and its top brands; the whole card links to the
// company page
export const CompanyDirectoryCard = ({ company }: ICompanyDirectoryCardProps) => {
  const t = useTranslations('CompanyDirectory');
  const tk = useTranslations('CompanyPage');
  const locale = useLocale();
  const localName = useLocalName();
  const name = localName({ mk: company.name, en: company.nameEn, sq: company.nameSq });
  const brands = company.topBrands.map((b) => localName({ mk: b.name, en: b.nameEn })).join(', ');

  return (
    <Link
      href={`/companies/${company.id}`}
      className="flex h-full min-w-0 gap-4 rounded-card border border-line bg-surface p-4 transition-shadow hover:shadow-md focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-teal"
    >
      <span className={`flex size-14 shrink-0 items-center justify-center rounded-control border border-line p-1.5 ${logoPlateClass(company.logoOnDark)}`}>
        {company.logoUrl ? (
          // eslint-disable-next-line @next/next/no-img-element -- external and API-served images, no next/image loader
          <img src={resolveAssetUrl(company.logoUrl)} alt="" className="max-h-full max-w-full object-contain" loading="lazy" />
        ) : (
          <BuildingOffice2Icon aria-hidden className="size-7 text-ink" />
        )}
      </span>
      <span className="min-w-0 flex-1">
        <span className="block truncate font-semibold text-foreground">{name}</span>
        <span className="mt-0.5 block truncate text-xs text-slate">
          {[company.kind ? tk(`kind.${company.kind}`) : undefined, company.country ? countryName(company.country, locale) : undefined]
            .filter(Boolean)
            .join(' · ')}
        </span>
        <span className="mt-2 block text-sm text-ink-2">
          {t('counts', { brands: company.brandCount, products: company.productCount })}
        </span>
        {brands ? <span className="mt-1 block truncate text-xs text-slate">{brands}</span> : null}
      </span>
    </Link>
  );
};
