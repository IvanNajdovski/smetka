'use client';

import { useTranslations } from 'next-intl';

import { Link } from '@/i18n/navigation';
import { useLocalName } from '@/hooks/use-local-name/use-local-name.hook';
import { ArrowLeftIcon } from '@heroicons/react/20/solid';

import { useLandingProductsInfiniteQuery } from '@/api/queries/landing/landing.queries';
import { resolveAssetUrl } from '@/utils/helpers/asset-url.helpers';

import { Skeleton } from '@smetka/ui';
import { CompareProductList } from '@/components/lists/compare-product-list/compare-product-list.component';
import { logoPlateClass } from '@/utils/helpers/logo.helpers';

import type { IChainDepartmentProductsProps } from './chain-department-products.types';

// a hero highlight's "View all": every product the chain sells in that
// department, its promotions first, then where it's under the market, then
// the rest, each card with every chain's price
export const ChainDepartmentProducts = ({ chainSlug, departmentId }: IChainDepartmentProductsProps) => {
  // the same query the list below runs (react-query shares it): the heading comes from its first page
  const t = useTranslations('ChainDepartment');
  const tc = useTranslations('ChainHero');
  const tp = useTranslations('ProductPage');
  const localName = useLocalName();
  const { data, isLoading, isError } = useLandingProductsInfiniteQuery({ departmentId, chain: chainSlug });

  const first = data?.pages[0];
  const department = first?.department
    ? localName({ mk: first.department.name, en: first.department.nameEn, sq: first.department.nameSq })
    : undefined;

  return (
    <section className="mx-auto w-full max-w-6xl px-4 pt-6 pb-16 sm:px-6">
      <Link href={first?.chain ? `/chains/${chainSlug}` : '/'} className="inline-flex items-center gap-1 text-sm text-slate hover:text-foreground">
        <ArrowLeftIcon aria-hidden className="size-4" />
        {first?.chain?.name ?? tp('home')}
      </Link>

      {isLoading ? (
        <Skeleton className="mt-4 mb-8 h-14 w-96 max-w-full" />
      ) : isError || !first?.chain || !first.department ? (
        <p className="mt-6 text-slate">{t('unavailable')}</p>
      ) : (
        <div className="mt-4 mb-8 flex items-center gap-4">
          {first.chain.logoUrl ? (
            <Link href={`/chains/${first.chain.slug}`} aria-label={tc('chainLink', { chain: first.chain.name })} className="shrink-0 rounded-card focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-teal">
              {/* eslint-disable-next-line @next/next/no-img-element -- external and API-served images, no next/image loader */}
              <img
                src={resolveAssetUrl(first.chain.logoUrl)}
                alt={tc('logoAlt', { chain: first.chain.name })}
                className={`size-14 rounded-card border border-line object-contain p-1.5 transition-colors hover:border-teal ${logoPlateClass(first.chain.logoOnDark)}`}
              />
            </Link>
          ) : null}
          <div>
            <h1 className="text-2xl font-semibold tracking-tight sm:text-3xl">
              {t.rich('title', {
                department: department ?? '',
                chain: first.chain.name,
                link: (chunks) => (
                  <Link href={`/chains/${first.chain?.slug}`} className="hover:text-teal">
                    {chunks}
                  </Link>
                ),
              })}
            </h1>
            <p className="mt-1 text-sm text-slate">
              {t('subtitle', { count: first.total, chain: first.chain.name })}
            </p>
          </div>
        </div>
      )}

      {isError ? null : (
        <CompareProductList
          departmentId={departmentId}
          chain={chainSlug}
          label={department ? t('label', { department, chain: first?.chain?.name ?? chainSlug }) : t('products')}
        />
      )}
    </section>
  );
};
