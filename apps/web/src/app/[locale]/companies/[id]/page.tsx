import { cache } from 'react';
import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { getTranslations, setRequestLocale } from 'next-intl/server';
import type { TLocale } from '@/i18n/routing';
import { ApiError } from '@smetka/api-client';
import type { ICompanyPage } from '@smetka/shared-types';

import { serverApiClient } from '@/api/server-api-client';
import { resolveAssetUrl } from '@/utils/helpers/asset-url.helpers';
import { companyDescription, companyJsonLd, companyName, jsonLdText, localeAlternates } from '@/utils/helpers/seo.helpers';

import { Header } from '@/components/layouts/header/header.component';
import { SiteFooter } from '@/components/layouts/site-footer/site-footer.component';
import { CompanyPage } from '@/components/layouts/company-page/company-page.component';

interface ICompanyRoutePageProps {
  params: Promise<{ locale: string; id: string }>;
}

// re-rendered at most hourly, like the brand page
export const revalidate = 3600;

// fetched once per request on the server (metadata and page share it); an
// unknown company, or one with no product in comparison, is a 404; an API
// that's down renders the shell and the client retries
const loadCompany = cache(async (id: string): Promise<ICompanyPage | undefined> => {
  try {
    return await serverApiClient.getCompanyPage(id);
  } catch (e) {
    if (e instanceof ApiError && (e.status === 404 || e.status === 400)) notFound();
    return undefined;
  }
});

export const generateMetadata = async ({ params }: ICompanyRoutePageProps): Promise<Metadata> => {
  const { locale, id } = await params;
  const data = await loadCompany(id);
  if (!data) return {};
  const t = await getTranslations({ locale: locale as TLocale, namespace: 'CompanyMeta' });
  const name = companyName(data, locale as TLocale);
  const description = companyDescription(data, locale as TLocale, t);
  return {
    title: t('title', { name }),
    description,
    alternates: localeAlternates(locale, `/companies/${id}`),
    openGraph: {
      title: t('heading', { name }),
      description,
      images: data.company.logoUrl ? [resolveAssetUrl(data.company.logoUrl)] : undefined,
    },
  };
};

// a company's page: /companies/<manufacturers id>, opened from a brand's or
// product's "Made by" / "Distributed in North Macedonia by"
const CompanyRoutePage = async ({ params }: ICompanyRoutePageProps) => {
  const { locale, id } = await params;
  setRequestLocale(locale as TLocale);
  const data = await loadCompany(id);
  return (
    <>
      <Header />
      <main className="flex-1">
        {data ? <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: jsonLdText(companyJsonLd(data, locale as TLocale)) }} /> : null}
        <CompanyPage companyId={id} initialData={data} />
      </main>
      <SiteFooter />
    </>
  );
};

export default CompanyRoutePage;
