import type { Metadata } from 'next';
import { getTranslations } from 'next-intl/server';
import type { TLocale } from '@/i18n/routing';

import { AuthShell } from '@/components/layouts/auth-shell/auth-shell.component';
import { ForgotPasswordForm } from '@/components/forms/forgot-password-form/forgot-password-form.component';

interface IPageProps {
  params: Promise<{ locale: string }>;
}

export const generateMetadata = async ({ params }: IPageProps): Promise<Metadata> => {
  const { locale } = await params;
  const t = await getTranslations({ locale: locale as TLocale, namespace: 'Auth' });
  return { title: `${t('forgotTitle')} · Сметка`, robots: { index: false } };
};

const ForgotPasswordPage = () => (
  <AuthShell mode="forgot">
    <ForgotPasswordForm />
  </AuthShell>
);

export default ForgotPasswordPage;
