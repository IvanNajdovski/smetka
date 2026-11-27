import type { Metadata } from 'next';
import { getTranslations, setRequestLocale } from 'next-intl/server';
import type { TLocale } from '@/i18n/routing';

import { localeAlternates } from '@/utils/helpers/seo.helpers';
import { Header } from '@/components/layouts/header/header.component';
import { SiteFooter } from '@/components/layouts/site-footer/site-footer.component';
import { LegalPage } from '@/components/layouts/legal-page/legal-page.component';

interface IPageProps {
  params: Promise<{ locale: string }>;
}

export const generateMetadata = async ({ params }: IPageProps): Promise<Metadata> => {
  const { locale } = await params;
  const t = await getTranslations({ locale: locale as TLocale, namespace: 'Privacy' });
  return {
    title: `${t('title')} · Сметка`,
    description: t('description'),
    alternates: localeAlternates(locale, '/privacy'),
  };
};

// /privacy: static text, the same for every visitor
const PrivacyRoutePage = async ({ params }: IPageProps) => {
  const { locale } = await params;
  setRequestLocale(locale as TLocale);
  return (
    <>
      <Header />
      <main className="flex-1">
        <LegalPage namespace="Privacy" />
      </main>
      <SiteFooter />
    </>
  );
};

export default PrivacyRoutePage;
