import { Suspense } from 'react';
import type { Metadata } from 'next';
import { getTranslations } from 'next-intl/server';
import type { TLocale } from '@/i18n/routing';

import { AuthShell } from '@/components/layouts/auth-shell/auth-shell.component';
import { ResetPasswordForm } from '@/components/forms/reset-password-form/reset-password-form.component';

interface IPageProps {
  params: Promise<{ locale: string }>;
}

export const generateMetadata = async ({ params }: IPageProps): Promise<Metadata> => {
  const { locale } = await params;
  const t = await getTranslations({ locale: locale as TLocale, namespace: 'Auth' });
  return { title: `${t('resetTitle')} · Сметка`, robots: { index: false }, referrer: 'no-referrer' };
};

// the token is in the address: no referrer, so it never leaves in a Referer header
const ResetPasswordPage = () => (
  <AuthShell mode="reset">
    <Suspense>
      <ResetPasswordForm />
    </Suspense>
  </AuthShell>
);

export default ResetPasswordPage;
