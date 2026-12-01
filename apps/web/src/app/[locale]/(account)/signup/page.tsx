import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { getTranslations } from 'next-intl/server';
import type { TLocale } from '@/i18n/routing';

import { SIGNUP_ENABLED } from '@/utils/constants/features.constants';
import { AuthShell } from '@/components/layouts/auth-shell/auth-shell.component';
import { SignupForm } from '@/components/forms/signup-form/signup-form.component';

interface IPageProps {
  params: Promise<{ locale: string }>;
}

export const generateMetadata = async ({ params }: IPageProps): Promise<Metadata> => {
  const { locale } = await params;
  const t = await getTranslations({ locale: locale as TLocale, namespace: 'Auth' });
  return { title: `${t('tabSignup')} · Сметка`, robots: { index: false } };
};

// 404 while sign-up is closed
const SignupPage = () => {
  if (!SIGNUP_ENABLED) notFound();
  return (
    <AuthShell mode="signup">
      <SignupForm />
    </AuthShell>
  );
};

export default SignupPage;
