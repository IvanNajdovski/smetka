import { Suspense } from 'react';
import type { Metadata } from 'next';
import { getTranslations } from 'next-intl/server';
import type { TLocale } from '@/i18n/routing';

import { AuthShell } from '@/components/layouts/auth-shell/auth-shell.component';
import { VerifyEmailStatus } from '@/components/indicators/verify-email-status/verify-email-status.component';

interface IPageProps {
  params: Promise<{ locale: string }>;
}

export const generateMetadata = async ({ params }: IPageProps): Promise<Metadata> => {
  const { locale } = await params;
  const t = await getTranslations({ locale: locale as TLocale, namespace: 'Auth' });
  return { title: `${t('verifyTitle')} · Сметка`, robots: { index: false }, referrer: 'no-referrer' };
};

const VerifyEmailPage = () => (
  <AuthShell mode="verify">
    <Suspense>
      <VerifyEmailStatus />
    </Suspense>
  </AuthShell>
);

export default VerifyEmailPage;
