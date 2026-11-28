import { cache } from 'react';
import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { getTranslations, setRequestLocale } from 'next-intl/server';
import type { TLocale } from '@/i18n/routing';
import type { ILandingProductRow } from '@smetka/shared-types';

import { serverApiClient } from '@/api/server-api-client';
import { LANDING_PRODUCTS_PAGE_SIZE } from '@/api/queries/landing/landing.queries';
import { categoryPath, categorySlug } from '@/utils/helpers/category-path.helpers';
import { localName } from '@/utils/helpers/locale-name.helpers';
import { breadcrumbJsonLd, itemListJsonLd, jsonLdText, localeAlternates } from '@/utils/helpers/seo.helpers';

import { Header } from '@/components/layouts/header/header.component';
import { SiteFooter } from '@/components/layouts/site-footer/site-footer.component';
import { ProductsPage } from '@/components/layouts/products-page/products-page.component';

interface ICategoryRoutePageProps {
  params: Promise<{ locale: string; slug: string[] }>;
}

// re-rendered at most hourly; the API caches the rows for 10 minutes
export const revalidate = 3600;

// the slugs → the department (and subcategory) rows, and a subcategory's
// first grid page. An unknown slug is a 404; an API that's down throws, so
// the error isn't cached as a 404 for an hour
const loadCategory = cache(async (slug: string[]) => {
  if (slug.length > 2) notFound();
  const all = await serverApiClient.getLandingProductRows();
  const departmentRow = all.rows.find((r) => categorySlug(r.category) === slug[0]);
  if (!departmentRow) notFound();
  const departmentRows = await serverApiClient.getLandingProductRows({ departmentId: departmentRow.category.id });
  const subcategoryRow = slug[1] ? departmentRows.rows.find((r) => categorySlug(r.category) === slug[1]) : undefined;
  if (slug[1] && !subcategoryRow) notFound();
  const grid = subcategoryRow
    ? await serverApiClient.getLandingProducts({ categoryId: subcategoryRow.category.id, page: 0, pageSize: LANDING_PRODUCTS_PAGE_SIZE })
    : undefined;
  return { all, departmentRow, departmentRows, subcategoryRow, grid };
});

const rowName = (locale: string, row: ILandingProductRow) =>
  localName(locale as TLocale, { mk: row.category.name, en: row.category.nameEn, sq: row.category.nameSq });

export const generateMetadata = async ({ params }: ICategoryRoutePageProps): Promise<Metadata> => {
  const { locale, slug } = await params;
  const t = await getTranslations({ locale: locale as TLocale, namespace: 'ProductsPage' });
  const { departmentRow, subcategoryRow } = await loadCategory(slug);
  const row = subcategoryRow ?? departmentRow;
  const name = rowName(locale, row);
  const title = t('categoryMetaTitle', { name });
  const description = t('categoryMetaDescription', { name, count: row.total });
  return {
    title,
    description,
    alternates: localeAlternates(locale, categoryPath(departmentRow.category, subcategoryRow?.category)),
    openGraph: { title, description },
  };
};

// /categories/<department>[/<subcategory>]: the /products page opened on
// one department (its subcategories as rows) or one subcategory (its grid)
const CategoryRoutePage = async ({ params }: ICategoryRoutePageProps) => {
  const { locale, slug } = await params;
  setRequestLocale(locale as TLocale);
  const t = await getTranslations({ locale: locale as TLocale, namespace: 'ProductsPage' });
  const { all, departmentRow, departmentRows, subcategoryRow, grid } = await loadCategory(slug);

  const crumbs = [
    { name: t('breadcrumbHome'), path: '/' },
    { name: t('title'), path: '/products' },
    { name: rowName(locale, departmentRow), path: categoryPath(departmentRow.category) },
    ...(subcategoryRow
      ? [{ name: rowName(locale, subcategoryRow), path: categoryPath(departmentRow.category, subcategoryRow.category) }]
      : []),
  ];
  // the products the page shows: the subcategory's first grid page, or each subcategory row's
  const products = grid ? grid.items : departmentRows.rows.flatMap((r) => r.items);
  const listed = products.map((p) => ({
    name: localName(locale as TLocale, { mk: p.name, en: p.nameEn }),
    path: `/products/${p.goldProductId}`,
  }));
  const jsonLd = [breadcrumbJsonLd(locale, crumbs), itemListJsonLd(locale, crumbs[crumbs.length - 1].name, listed)];

  return (
    <>
      <Header />
      <main className="flex-1">
        <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: jsonLdText(jsonLd) }} />
        <ProductsPage
          initialRows={all}
          initialDepartmentRows={departmentRows}
          initialGrid={grid && subcategoryRow ? { categoryId: subcategoryRow.category.id, page: grid } : undefined}
        />
      </main>
      <SiteFooter />
    </>
  );
};

export default CategoryRoutePage;
