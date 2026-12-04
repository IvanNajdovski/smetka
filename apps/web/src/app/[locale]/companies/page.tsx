import type { Metadata } from 'next';
import { setRequestLocale } from 'next-intl/server';
import type { TLocale } from '@/i18n/routing';

import { Header } from '@/components/layouts/header/header.component';
import { SiteFooter } from '@/components/layouts/site-footer/site-footer.component';
import { CompanyDirectoryPage } from '@/components/layouts/company-directory-page/company-directory-page.component';

interface ICompaniesRoutePageProps {
  params: Promise<{ locale: string }>;
}

// signed-in users only for now, like the company pages: an empty noindex
// shell from the server, the list fetched on the client once signed in
export const metadata: Metadata = { robots: { index: false, follow: false } };

// /companies: every maker and distributor with a page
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
