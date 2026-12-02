import type { Metadata } from 'next';
import { getTranslations, setRequestLocale } from 'next-intl/server';
import type { TLocale } from '@/i18n/routing';

import { Header } from '@/components/layouts/header/header.component';
import { SiteFooter } from '@/components/layouts/site-footer/site-footer.component';
import { ShoppingList } from '@/components/layouts/shopping-list/shopping-list.component';

interface IListPageProps {
  params: Promise<{ locale: string; id: string }>;
}

// one of a signed-in user's saved lists: private, nothing for search engines
export const generateMetadata = async ({ params }: IListPageProps): Promise<Metadata> => {
  const { locale } = await params;
  const t = await getTranslations({ locale: locale as TLocale, namespace: 'ShoppingList' });
  return { title: t('metaTitle'), robots: { index: false, follow: true } };
};

const SavedListPage = async ({ params }: IListPageProps) => {
  const { locale, id } = await params;
  setRequestLocale(locale as TLocale);
  return (
    <>
      <Header />
      <main className="flex-1">
        <ShoppingList listId={id} />
      </main>
      <SiteFooter />
    </>
  );
};

export default SavedListPage;
