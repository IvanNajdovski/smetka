'use client';

import { BuildingOffice2Icon } from '@heroicons/react/20/solid';
import { useLocale, useTranslations } from 'next-intl';

import { Link } from '@/i18n/navigation';
import { useLocalName } from '@/hooks/use-local-name/use-local-name.hook';
import { resolveAssetUrl, resolveThumbUrl } from '@/utils/helpers/asset-url.helpers';
import { countryName } from '@/utils/helpers/country.helpers';
import { logoPlateClass } from '@/utils/helpers/logo.helpers';

import type { ICompanyDirectoryCardProps } from './company-directory-card.types';

// one company on /companies: logo (or an icon), name, kind and country, the
// description cut to two lines, its top brands as logo tiles (each a link to
// the brand page, "+N" to the company page's brands) and its brand and product counts. The
// name is the card's link to the company page, stretched over the card; the
// brand tiles sit above it so they stay their own links.
export const CompanyDirectoryCard = ({ company }: ICompanyDirectoryCardProps) => {
  const t = useTranslations('CompanyDirectory');
  const tk = useTranslations('CompanyPage');
  const tb = useTranslations('BrandPage');
  const locale = useLocale();
  const localName = useLocalName();
  const name = localName({ mk: company.name, en: company.nameEn, sq: company.nameSq });
  const description = company.description
    ? localName({ mk: company.descriptionMk || company.description, en: company.description, sq: company.descriptionSq })
    : undefined;
  const moreBrands = company.brandCount - company.topBrands.length;
  const meta = [company.kind ? tk(`kind.${company.kind}`) : undefined, company.country ? countryName(company.country, locale) : undefined]
    .filter(Boolean)
    .join(' · ');

  return (
    <article className="relative flex h-full min-w-0 flex-col rounded-card border border-line bg-surface p-4 transition-shadow focus-within:shadow-md hover:shadow-md">
      <div className="flex min-w-0 items-center gap-3">
        <span className={`flex size-14 shrink-0 items-center justify-center rounded-control border border-line p-1.5 ${logoPlateClass(company.logoOnDark)}`}>
          {company.logoUrl ? (
            // eslint-disable-next-line @next/next/no-img-element -- external and API-served images, no next/image loader
            <img src={resolveAssetUrl(company.logoUrl)} alt="" className="max-h-full max-w-full object-contain" loading="lazy" />
          ) : (
            <BuildingOffice2Icon aria-hidden className="size-7 text-ink" />
          )}
        </span>
        <div className="min-w-0">
          <h2 className="line-clamp-2 font-semibold break-words text-foreground">
            <Link
              href={`/companies/${company.id}`}
              className="after:absolute after:inset-0 after:rounded-card hover:text-teal focus-visible:outline-none focus-visible:after:outline-2 focus-visible:after:outline-offset-2 focus-visible:after:outline-teal"
            >
              {name}
            </Link>
          </h2>
          {meta ? <p className="mt-0.5 truncate text-xs text-slate">{meta}</p> : null}
        </div>
      </div>

      {description ? <p className="mt-3 line-clamp-2 text-sm leading-5 text-ink-2">{description}</p> : null}

      {company.topBrands.length ? (
        <ul aria-label={t('brandsLabel', { company: name })} className="relative z-10 mt-3 flex flex-wrap gap-1.5">
          {company.topBrands.map((b) => {
            const brandName = localName({ mk: b.name, en: b.nameEn });
            return (
              <li key={b.id}>
                <Link
                  href={`/brands/${b.id}`}
                  title={brandName}
                  className={`flex size-10 items-center justify-center rounded-control border border-line p-1 transition-colors hover:border-teal focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-teal ${logoPlateClass(b.logoOnDark)}`}
                >
                  {b.logoUrl ? (
                    // eslint-disable-next-line @next/next/no-img-element -- external and API-served images, no next/image loader
                    <img src={resolveThumbUrl(b.logoUrl)} alt={tb('logoAlt', { brand: brandName })} className="max-h-full max-w-full object-contain" loading="lazy" />
                  ) : (
                    <span className="text-sm font-semibold text-ink">
                      <span aria-hidden>{brandName.charAt(0)}</span>
                      <span className="sr-only">{brandName}</span>
                    </span>
                  )}
                </Link>
              </li>
            );
          })}
          {moreBrands > 0 ? (
            <li>
              <Link
                href={`/companies/${company.id}#brands`}
                aria-label={t('moreBrands', { count: moreBrands, company: name })}
                className="flex size-10 items-center justify-center rounded-control border border-dashed border-line text-xs font-medium text-slate transition-colors hover:border-teal hover:text-teal focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-teal"
              >
                +{moreBrands}
              </Link>
            </li>
          ) : null}
        </ul>
      ) : null}

      <p className="mt-auto pt-3 text-xs text-slate">{t('counts', { brands: company.brandCount, products: company.productCount })}</p>
    </article>
  );
};
