'use client';

import { useMemo, useState } from 'react';
import { useLocale, useTranslations } from 'next-intl';
import { ApiError } from '@smetka/api-client';
import { ArrowDownIcon, ArrowLeftIcon, ArrowTopRightOnSquareIcon, BuildingOffice2Icon } from '@heroicons/react/20/solid';

import { Link } from '@/i18n/navigation';
import { useLocalName } from '@/hooks/use-local-name/use-local-name.hook';
import { useCompanyDealsInfiniteQuery, useCompanyPageQuery } from '@/api/queries/landing/landing.queries';
import { resolveAssetUrl } from '@/utils/helpers/asset-url.helpers';
import { logoPlateClass } from '@/utils/helpers/logo.helpers';
import { countryName } from '@/utils/helpers/country.helpers';
import { formatDay } from '@/utils/helpers/date.helpers';

import { Skeleton } from '@smetka/ui';
import { CompanyBrandCard } from '@/components/cards/company-brand-card/company-brand-card.component';
import { CompareProductList } from '@/components/lists/compare-product-list/compare-product-list.component';
import { ProductGrid } from '@/components/lists/product-grid/product-grid.component';
import { FilterChipRow } from '@/components/navigation/filter-chip-row/filter-chip-row.component';

import { COMPANY_BRANDS_SHOWN, COMPANY_DEALS_LINK_MIN_BRANDS } from './company-page.constants';
import type { ICompanyPageProps } from './company-page.types';

// /companies/[id]: a maker's, brand owner's or distributor's page. The
// brand page's header (logo, name, kind, country, description, counts,
// website), the brands it makes and the brands it distributes in North
// Macedonia, its products on promotion today (the home page's deals), then
// every product of those brands on the compare list with department chips
export const CompanyPage = ({ companyId, initialData }: ICompanyPageProps) => {
  const locale = useLocale();
  const t = useTranslations('CompanyPage');
  const tc = useTranslations('Common');
  const th = useTranslations('ChainHero');
  const localName = useLocalName();
  const { data, isLoading, error, refetch } = useCompanyPageQuery(companyId, initialData);
  const deals = useCompanyDealsInfiniteQuery(companyId);

  // gone, or only not loaded (then it can be tried again)
  const isMissing = error instanceof ApiError && [400, 404].includes(error.status);

  const [openGroups, setOpenGroups] = useState<string[]>([]);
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
  const dealDay = deals.data?.pages[0]?.day;

  return (
    <section className="mx-auto w-full max-w-6xl px-4 pt-6 pb-16 sm:px-6">
      <Link href="/companies" className="inline-flex items-center gap-1 py-1 -my-1 text-sm text-slate hover:text-foreground">
        <ArrowLeftIcon aria-hidden className="size-4" />
        {t('allCompanies')}
      </Link>

      {isLoading ? (
        <Skeleton className="mt-4 h-56 rounded-card" />
      ) : !data || !company ? (
        <div className="mt-6 flex flex-col items-start gap-3">
          <p className="text-slate">{t(isMissing ? 'unavailable' : 'loadError')}</p>
          {isMissing ? null : (
            <button type="button" onClick={() => void refetch()} className="rounded-chip border border-line bg-surface px-5 py-2 text-sm font-medium text-teal transition-colors hover:border-teal focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-teal">
              {tc('retry')}
            </button>
          )}
        </div>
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
                {dealTotal > 0 && brandCount >= COMPANY_DEALS_LINK_MIN_BRANDS ? (
                  <a
                    href="#company-deals"
                    className="inline-flex items-center gap-1.5 rounded-control border border-line bg-surface px-4 py-2.5 text-sm font-medium text-foreground transition-colors hover:border-ink-2/40 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-teal"
                  >
                    {t('viewDeals')}
                    <span className="text-slate tabular-nums">{dealTotal}</span>
                  </a>
                ) : null}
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
            .map((g, groupIndex) => (
              <div key={g.key} id={groupIndex === 0 ? 'brands' : undefined} className="mt-10 scroll-mt-20">
                <h2 className="mb-4 text-xl font-semibold tracking-tight">{g.title}</h2>
                <ul className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
                  {/* the rest are hidden, not left out, so their links stay in the page's HTML */}
                  {g.brands.map((b, i) => (
                    <li key={b.id} className={i < COMPANY_BRANDS_SHOWN || openGroups.includes(g.key) ? 'min-w-0' : 'hidden'}>
                      <CompanyBrandCard brand={b} />
                    </li>
                  ))}
                </ul>
                {g.brands.length > COMPANY_BRANDS_SHOWN && !openGroups.includes(g.key) ? (
                  <div className="mt-4 flex justify-center">
                    <button type="button" onClick={() => setOpenGroups((open) => [...open, g.key])} className="rounded-chip border border-line bg-surface px-5 py-2 text-sm font-medium text-teal transition-colors hover:border-teal focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-teal">
                      {t('showAllBrands', { count: g.brands.length })}
                    </button>
                  </div>
                ) : null}
              </div>
            ))}

          <div id="company-deals" className="mt-10 mb-4 scroll-mt-20">
            <h2 className="text-xl font-semibold tracking-tight">
              {t('deals')}
              {dealTotal > 0 ? <span className="ml-2 font-normal text-slate tabular-nums">{dealTotal}</span> : null}
            </h2>
            {dealTotal > 0 && dealDay ? <p className="mt-1 text-sm text-slate">{th('source', { day: formatDay(dealDay, locale) })}</p> : null}
          </div>
          <ProductGrid
            products={dealItems}
            label={t('dealsLabel', { company: name })}
            isLoading={deals.isLoading}
            isError={deals.isError}
            isLoadMoreError={deals.isFetchNextPageError}
            onRetry={() => void deals.refetch()}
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
