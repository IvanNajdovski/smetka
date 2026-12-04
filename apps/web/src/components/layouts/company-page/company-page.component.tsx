'use client';

import { notFound } from 'next/navigation';
import { useAuth } from '@/context/auth/useAuth.hook';

import { useMemo, useState } from 'react';
import { useLocale, useTranslations } from 'next-intl';
import { ArrowDownIcon, ArrowLeftIcon, ArrowTopRightOnSquareIcon, BuildingOffice2Icon } from '@heroicons/react/20/solid';

import { Link } from '@/i18n/navigation';
import { useLocalName } from '@/hooks/use-local-name/use-local-name.hook';
import { useCompanyDealsInfiniteQuery, useCompanyPageQuery } from '@/api/queries/landing/landing.queries';
import { resolveAssetUrl } from '@/utils/helpers/asset-url.helpers';
import { logoPlateClass } from '@/utils/helpers/logo.helpers';
import { countryName } from '@/utils/helpers/country.helpers';

import { Skeleton } from '@smetka/ui';
import { CompanyBrandCard } from '@/components/cards/company-brand-card/company-brand-card.component';
import { CompareProductList } from '@/components/lists/compare-product-list/compare-product-list.component';
import { ProductGrid } from '@/components/lists/product-grid/product-grid.component';
import { FilterChipRow } from '@/components/navigation/filter-chip-row/filter-chip-row.component';

import type { ICompanyPageProps } from './company-page.types';

// /companies/[id]: a maker's, brand owner's or distributor's page. The
// brand page's header (logo, name, kind, country, description, counts,
// website), the brands it makes and the brands it distributes in North
// Macedonia, its products on promotion today (the home page's deals), then
// every product of those brands on the compare list with department chips
// signed-in users only for now: nothing renders until the session is known,
// and anyone else gets the 404 page
export const CompanyPage = (props: ICompanyPageProps) => {
  const { isHydrated, isUserLoading, isAuthenticated, accessToken } = useAuth();
  if (!isHydrated || (Boolean(accessToken) && isUserLoading)) {
    return (
      <section className="mx-auto w-full max-w-6xl px-4 pt-6 pb-16 sm:px-6">
        <Skeleton className="mt-10 h-56 rounded-card" />
      </section>
    );
  }
  if (!isAuthenticated) notFound();
  return <CompanyPageContent {...props} />;
};

const CompanyPageContent = ({ companyId, initialData }: ICompanyPageProps) => {
  const locale = useLocale();
  const t = useTranslations('CompanyPage');
  const tp = useTranslations('ProductPage');
  const localName = useLocalName();
  const { data, isLoading, isError } = useCompanyPageQuery(companyId, initialData);
  const deals = useCompanyDealsInfiniteQuery(companyId);

  const [departmentId, setDepartmentId] = useState<string | undefined>();

  const company = data?.company;
  const name = company ? localName({ mk: company.name, en: company.nameEn, sq: company.nameSq }) : '';
  const description = company?.description
    ? localName({ mk: company.descriptionMk || company.description, en: company.description, sq: company.descriptionSq })
    : undefined;
  const brandCount = data ? data.madeBrands.length + data.distributedBrands.length : 0;
  const stats = data
    ? [
        { label: t('statBrands'), value: brandCount },
        { label: t('statProducts'), value: data.productCount },
        { label: t('statDepartments'), value: data.departments.length },
      ].filter((s) => s.value > 0)
    : [];
  const departmentOptions = useMemo(
    () =>
      (data?.departments ?? []).map((d) => ({
        id: d.id,
        label: localName({ mk: d.name, en: d.nameEn, sq: d.nameSq }),
        count: d.productCount,
      })),
    [data, localName],
  );
  const dealItems = useMemo(() => (deals.data?.pages ?? []).flatMap((p) => p.items), [deals.data]);
  const dealTotal = deals.data?.pages[0]?.total ?? 0;

  return (
    <section className="mx-auto w-full max-w-6xl px-4 pt-6 pb-16 sm:px-6">
      <Link href="/" className="inline-flex items-center gap-1 py-1 -my-1 text-sm text-slate hover:text-foreground">
        <ArrowLeftIcon aria-hidden className="size-4" />
        {tp('home')}
      </Link>

      {isLoading ? (
        <Skeleton className="mt-4 h-56 rounded-card" />
      ) : isError || !data || !company ? (
        <p className="mt-6 text-slate">{t('unavailable')}</p>
      ) : (
        <>
          <header className="relative isolate mt-4 overflow-hidden rounded-card border border-line bg-[color-mix(in_oklab,var(--color-teal)_6%,var(--color-background))]">
            <div aria-hidden className="h-1.5 bg-teal" />
            <div className="flex flex-col gap-5 p-5 sm:p-8">
              <div className="flex items-center gap-4 sm:gap-5">
                <span className={`flex size-20 shrink-0 items-center justify-center rounded-card border border-line p-2.5 shadow-lg shadow-ink/10 sm:size-24 ${logoPlateClass(company.logoOnDark)}`}>
                  {company.logoUrl ? (
                    // eslint-disable-next-line @next/next/no-img-element -- external and API-served images, no next/image loader
                    <img src={resolveAssetUrl(company.logoUrl)} alt={t('logoAlt', { company: name })} className="max-h-full max-w-full object-contain" />
                  ) : (
                    <BuildingOffice2Icon aria-hidden className="size-10 text-ink" />
                  )}
                </span>
                <div className="min-w-0">
                  {company.kind || company.country ? (
                    <p className="mb-1 flex flex-wrap items-center gap-2 text-xs">
                      {company.kind ? (
                        <span className="inline-flex rounded-chip bg-teal-soft px-2.5 py-0.5 font-medium text-teal">{t(`kind.${company.kind}`)}</span>
                      ) : null}
                      {company.country ? <span className="text-slate">{countryName(company.country, locale)}</span> : null}
                    </p>
                  ) : null}
                  <h1 className="text-3xl font-semibold tracking-tight text-balance break-words sm:text-4xl">{name}</h1>
                  {name !== company.name ? <p className="text-sm text-slate">{company.name}</p> : null}
                </div>
              </div>

              {description ? <p className="max-w-3xl text-sm leading-6 text-ink-2 sm:text-base sm:leading-7">{description}</p> : null}

              {stats.length ? (
                <dl className="flex max-w-xl gap-2 sm:gap-3">
                  {stats.map((s) => (
                    <div key={s.label} className="min-w-0 flex-1 rounded-control border border-line bg-surface/80 px-3 py-2.5 sm:px-4 sm:py-3">
                      <dt className="truncate text-xs text-slate">{s.label}</dt>
                      <dd className="mt-0.5 text-xl font-semibold tracking-tight text-foreground tabular-nums sm:text-2xl">{s.value}</dd>
                    </div>
                  ))}
                </dl>
              ) : null}

              <div className="flex flex-wrap gap-2">
                <a
                  href="#company-products"
                  className="inline-flex items-center gap-1.5 rounded-control bg-ink px-4 py-2.5 text-sm font-medium text-paper transition-colors hover:bg-ink-hover focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-teal"
                >
                  {t('comparePrices')}
                  <ArrowDownIcon aria-hidden className="size-4" />
                </a>
                {company.websiteUrl ? (
                  <a
                    href={company.websiteUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1.5 rounded-control border border-line bg-surface px-4 py-2.5 text-sm font-medium text-foreground transition-colors hover:border-ink-2/40 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-teal"
                  >
                    {t('website')}
                    <ArrowTopRightOnSquareIcon aria-hidden className="size-3.5 text-ink-2" />
                  </a>
                ) : null}
              </div>
            </div>
          </header>

          {[
            { key: 'made', title: t('madeBrands'), brands: data.madeBrands },
            { key: 'distributed', title: t('distributedBrands'), brands: data.distributedBrands },
          ]
            .filter((g) => g.brands.length)
            .map((g) => (
              <div key={g.key} className="mt-10">
                <h2 className="mb-4 text-xl font-semibold tracking-tight">{g.title}</h2>
                <ul className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
                  {g.brands.map((b) => (
                    <li key={b.id} className="min-w-0">
                      <CompanyBrandCard brand={b} />
                    </li>
                  ))}
                </ul>
              </div>
            ))}

          <h2 className="mt-10 mb-4 text-xl font-semibold tracking-tight">{t('deals')}</h2>
          <ProductGrid
            products={dealItems}
            label={t('dealsLabel', { company: name })}
            isLoading={deals.isLoading}
            isError={deals.isError}
            total={dealTotal}
            hasNextPage={deals.hasNextPage}
            isFetchingNextPage={deals.isFetchingNextPage}
            onLoadMore={() => deals.fetchNextPage()}
            emptyText={t('noDeals')}
          />

          <h2 id="company-products" className="mt-12 mb-4 scroll-mt-20 text-xl font-semibold tracking-tight">
            {t('products', { company: name })}
          </h2>
          {departmentOptions.length > 1 ? (
            <FilterChipRow
              options={departmentOptions}
              value={departmentId}
              onChange={setDepartmentId}
              allLabel={t('all')}
              label={t('filterLabel')}
              className="mb-4"
            />
          ) : null}
          <CompareProductList
            companyId={companyId}
            departmentId={departmentId}
            label={t('products', { company: name })}
            emptyText={t('empty', { company: name })}
          />
        </>
      )}
    </section>
  );
};
