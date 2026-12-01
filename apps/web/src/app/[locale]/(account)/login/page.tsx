import type { Metadata } from 'next';
import { getTranslations } from 'next-intl/server';
import type { TLocale } from '@/i18n/routing';

import { AuthShell } from '@/components/layouts/auth-shell/auth-shell.component';
import { LoginForm } from '@/components/forms/login-form/login-form.component';

interface IPageProps {
  params: Promise<{ locale: string }>;
}

export const generateMetadata = async ({ params }: IPageProps): Promise<Metadata> => {
  const { locale } = await params;
  const t = await getTranslations({ locale: locale as TLocale, namespace: 'Auth' });
  return { title: `${t('tabLogin')} · Сметка`, robots: { index: false } };
};

const LoginPage = () => (
  <AuthShell mode="login">
    <LoginForm />
  </AuthShell>
);

export default LoginPage;
