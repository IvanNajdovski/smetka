import type { Metadata } from 'next';
import { getTranslations, setRequestLocale } from 'next-intl/server';
import type { TLocale } from '@/i18n/routing';

import { Header } from '@/components/layouts/header/header.component';
import { SiteFooter } from '@/components/layouts/site-footer/site-footer.component';
import { SharedList } from '@/components/layouts/shared-list/shared-list.component';

interface ISharedListPageProps {
  params: Promise<{ locale: string; token: string }>;
}

// a list someone shared: open to anyone with the link, never indexed
export const generateMetadata = async ({ params }: ISharedListPageProps): Promise<Metadata> => {
  const { locale } = await params;
  const t = await getTranslations({ locale: locale as TLocale, namespace: 'ShoppingList' });
  return { title: t('sharedMetaTitle'), robots: { index: false, follow: false }, referrer: 'no-referrer' };
};

const SharedListPage = async ({ params }: ISharedListPageProps) => {
  const { locale, token } = await params;
  setRequestLocale(locale as TLocale);
  return (
    <>
      <Header />
      <main className="flex-1">
        <SharedList token={token} />
      </main>
      <SiteFooter />
    </>
  );
};

export default SharedListPage;
