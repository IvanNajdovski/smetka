import type { Metadata } from 'next';
import { getTranslations, setRequestLocale } from 'next-intl/server';
import type { TLocale } from '@/i18n/routing';

import { Header } from '@/components/layouts/header/header.component';
import { SiteFooter } from '@/components/layouts/site-footer/site-footer.component';
import { ShopPage } from '@/components/layouts/shop-page/shop-page.component';

interface IShopRouteProps {
  params: Promise<{ locale: string }>;
}

// the visitor's own shopping trip (in their browser or account): nothing for search engines
export const generateMetadata = async ({ params }: IShopRouteProps): Promise<Metadata> => {
  const { locale } = await params;
  const t = await getTranslations({ locale: locale as TLocale, namespace: 'Shop' });
  return { title: t('metaTitle'), robots: { index: false, follow: true } };
};

const ShopRoute = async ({ params }: IShopRouteProps) => {
  const { locale } = await params;
  setRequestLocale(locale as TLocale);
  return (
    <>
      <Header />
      <main className="flex-1">
        <ShopPage />
      </main>
      <SiteFooter />
    </>
  );
};

export default ShopRoute;
