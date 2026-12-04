import type { Metadata } from 'next';
import { setRequestLocale } from 'next-intl/server';
import type { TLocale } from '@/i18n/routing';

import { Header } from '@/components/layouts/header/header.component';
import { SiteFooter } from '@/components/layouts/site-footer/site-footer.component';
import { CompanyPage } from '@/components/layouts/company-page/company-page.component';

interface ICompanyRoutePageProps {
  params: Promise<{ locale: string; id: string }>;
}

// Company pages are for signed-in users only for now. Sign-in lives in the
// browser (a stored token), so the server renders an empty shell: no company
// data, JSON-LD or title in the HTML, not indexed and not in the sitemap. The
// page fetches its data on the client once the session is known; anyone not
// signed in gets the 404 page. To make them public again, restore the server
// fetch, metadata and JSON-LD (git history) and the sitemap entry.
export const metadata: Metadata = { robots: { index: false, follow: false } };

// a company's page: /companies/<manufacturers id>, opened from a brand's or
// product's "Made by" / "Distributed in North Macedonia by"
const CompanyRoutePage = async ({ params }: ICompanyRoutePageProps) => {
  const { locale, id } = await params;
  setRequestLocale(locale as TLocale);
  return (
    <>
      <Header />
      <main className="flex-1">
        <CompanyPage companyId={id} />
      </main>
      <SiteFooter />
    </>
  );
};

export default CompanyRoutePage;
