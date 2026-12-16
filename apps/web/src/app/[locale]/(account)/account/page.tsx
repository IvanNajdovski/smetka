import type { Metadata } from 'next';
import { getTranslations } from 'next-intl/server';
import type { TLocale } from '@/i18n/routing';

import { Header } from '@/components/layouts/header/header.component';
import { SiteFooter } from '@/components/layouts/site-footer/site-footer.component';
import { AccountSettings } from '@/components/layouts/account-settings/account-settings.component';

interface IPageProps {
  params: Promise<{ locale: string }>;
}

export const generateMetadata = async ({ params }: IPageProps): Promise<Metadata> => {
  const { locale } = await params;
  const t = await getTranslations({ locale: locale as TLocale, namespace: 'AccountSettings' });
  return { title: `${t('title')} · Сметка`, robots: { index: false } };
};

// the account menu's "Account settings"
const AccountSettingsRoute = () => (
  <>
    <Header />
    <main className="flex-1">
      <AccountSettings />
    </main>
    <SiteFooter />
  </>
);

export default AccountSettingsRoute;
