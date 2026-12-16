import type { Metadata } from 'next';
import { getTranslations } from 'next-intl/server';
import type { TLocale } from '@/i18n/routing';

import { AuthShell } from '@/components/layouts/auth-shell/auth-shell.component';
import { LoginForm } from '@/components/forms/login-form/login-form.component';
import { safeReturnTo } from '@/utils/helpers/return-to.helpers';

interface IPageProps {
  params: Promise<{ locale: string }>;
  searchParams: Promise<{ next?: string | string[] }>;
}

export const generateMetadata = async ({ params }: IPageProps): Promise<Metadata> => {
  const { locale } = await params;
  const t = await getTranslations({ locale: locale as TLocale, namespace: 'Auth' });
  return { title: `${t('tabLogin')} · Сметка`, robots: { index: false } };
};

// ?next= is the page to go back to after logging in
const LoginPage = async ({ searchParams }: IPageProps) => {
  const { next } = await searchParams;
  const returnTo = safeReturnTo(typeof next === 'string' ? next : undefined);
  return (
    <AuthShell mode="login" returnTo={returnTo}>
      <LoginForm returnTo={returnTo} />
    </AuthShell>
  );
};

export default LoginPage;
