import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { getTranslations } from 'next-intl/server';
import type { TLocale } from '@/i18n/routing';

import { SIGNUP_ENABLED } from '@/utils/constants/features.constants';
import { AuthShell } from '@/components/layouts/auth-shell/auth-shell.component';
import { SignupForm } from '@/components/forms/signup-form/signup-form.component';
import { safeReturnTo } from '@/utils/helpers/return-to.helpers';

interface IPageProps {
  params: Promise<{ locale: string }>;
  searchParams: Promise<{ next?: string | string[] }>;
}

export const generateMetadata = async ({ params }: IPageProps): Promise<Metadata> => {
  const { locale } = await params;
  const t = await getTranslations({ locale: locale as TLocale, namespace: 'Auth' });
  return { title: `${t('tabSignup')} · Сметка`, robots: { index: false } };
};

// 404 while sign-up is closed; ?next= is the page to go back to
const SignupPage = async ({ searchParams }: IPageProps) => {
  if (!SIGNUP_ENABLED) notFound();
  const { next } = await searchParams;
  const returnTo = safeReturnTo(typeof next === 'string' ? next : undefined);
  return (
    <AuthShell mode="signup" returnTo={returnTo}>
      <SignupForm returnTo={returnTo} />
    </AuthShell>
  );
};

export default SignupPage;
