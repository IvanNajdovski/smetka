import { cache } from 'react';
import type { Metadata } from 'next';
import { getTranslations, setRequestLocale } from 'next-intl/server';
import type { TLocale } from '@/i18n/routing';
import type { ICompanyDirectory } from '@smetka/shared-types';

import { serverApiClient } from '@/api/server-api-client';
import { COMPANY_DIRECTORY_PAGE_SIZE } from '@/api/queries/landing/landing.queries';
import { localName } from '@/utils/helpers/locale-name.helpers';
import { breadcrumbJsonLd, itemListJsonLd, jsonLdText, localeAlternates } from '@/utils/helpers/seo.helpers';

import { Header } from '@/components/layouts/header/header.component';
import { SiteFooter } from '@/components/layouts/site-footer/site-footer.component';
import { CompanyDirectoryPage } from '@/components/layouts/company-directory-page/company-directory-page.component';

interface ICompaniesRoutePageProps {
  params: Promise<{ locale: string }>;
}

// re-rendered at most hourly, like /brands
export const revalidate = 3600;

// the first page, most products first; an API that's down renders the
// shell and the client retries
const loadCompanies = cache(async (): Promise<ICompanyDirectory | undefined> => {
  try {
    return await serverApiClient.getCompanyDirectory({ page: 0, pageSize: COMPANY_DIRECTORY_PAGE_SIZE });
  } catch {
    return undefined;
  }
});

export const generateMetadata = async ({ params }: ICompaniesRoutePageProps): Promise<Metadata> => {
  const { locale } = await params;
  const t = await getTranslations({ locale: locale as TLocale, namespace: 'CompanyDirectory' });
  const title = t('metaTitle');
  const description = t('metaDescription');
  return { title, description, alternates: localeAlternates(locale, '/companies'), openGraph: { title, description } };
};

// /companies: every maker and distributor with a page, searchable
const CompaniesRoutePage = async ({ params }: ICompaniesRoutePageProps) => {
  const { locale } = await params;
  setRequestLocale(locale as TLocale);
  const data = await loadCompanies();
  const t = await getTranslations({ locale: locale as TLocale, namespace: 'CompanyDirectory' });
  const tp = await getTranslations({ locale: locale as TLocale, namespace: 'ProductsPage' });
  const jsonLd = [
    breadcrumbJsonLd(locale, [
      { name: tp('breadcrumbHome'), path: '/' },
      { name: t('title'), path: '/companies' },
    ]),
    ...(data
      ? [
          itemListJsonLd(
            locale,
            t('title'),
            data.items.map((c) => ({ name: localName(locale as TLocale, { mk: c.name, en: c.nameEn, sq: c.nameSq }), path: `/companies/${c.id}` })),
          ),
        ]
      : []),
  ];
  return (
    <>
      <Header />
      <main className="flex-1">
        <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: jsonLdText(jsonLd) }} />
        <CompanyDirectoryPage initialPage={data} />
      </main>
      <SiteFooter />
    </>
  );
};

export default CompaniesRoutePage;
