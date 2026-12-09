import type { Metadata } from 'next';
import { getTranslations, setRequestLocale } from 'next-intl/server';
import type { TLocale } from '@/i18n/routing';

import { localeAlternates } from '@/utils/helpers/seo.helpers';

import { Header } from '@/components/layouts/header/header.component';
import { SiteFooter } from '@/components/layouts/site-footer/site-footer.component';
import { CompanyDirectoryPage } from '@/components/layouts/company-directory-page/company-directory-page.component';

interface ICompaniesRoutePageProps {
  params: Promise<{ locale: string }>;
}

export const generateMetadata = async ({ params }: ICompaniesRoutePageProps): Promise<Metadata> => {
  const { locale } = await params;
  const t = await getTranslations({ locale: locale as TLocale, namespace: 'CompanyDirectory' });
  const title = t('metaTitle');
  const description = t('metaDescription');
  return { title, description, alternates: localeAlternates(locale, '/companies'), openGraph: { title, description } };
};

// /companies: every maker and distributor with a page (the list is fetched
// on the client)
const CompaniesRoutePage = async ({ params }: ICompaniesRoutePageProps) => {
  const { locale } = await params;
  setRequestLocale(locale as TLocale);
  return (
    <>
      <Header />
      <main className="flex-1">
        <CompanyDirectoryPage />
      </main>
      <SiteFooter />
    </>
  );
};

export default CompaniesRoutePage;
