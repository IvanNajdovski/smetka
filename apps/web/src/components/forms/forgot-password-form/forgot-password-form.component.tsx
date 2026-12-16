'use client';

import { forgotPasswordSchema } from '@smetka/validation';
import { FormBanner, FormField } from '@smetka/ui';
import { useLocale, useTranslations } from 'next-intl';
import { useState, type FormEvent } from 'react';

import { Link } from '@/i18n/navigation';
import { useFormSubmit } from '@/hooks/use-form-submit/use-form-submit.hook';
import { useForgotPasswordMutation } from '@/api/queries/auth/auth.queries';
import { SubmitButton } from '@/components/buttons/submit-button/submit-button.component';

// /forgot-password: the address to send a reset link to. The answer is the
// same whether or not it has an account, so the page never tells.
export const ForgotPasswordForm = () => {
  const t = useTranslations('Auth');
  const locale = useLocale() as 'mk' | 'en' | 'sq';
  const mutation = useForgotPasswordMutation();

  const [email, setEmail] = useState('');
  const [isSent, setIsSent] = useState(false);

  const { fieldErrors, formError, submit } = useFormSubmit({
    schema: forgotPasswordSchema,
    mutateAsync: mutation.mutateAsync,
    genericErrorMessage: t('genericError'),
    onSuccess: () => setIsSent(true),
  });

  const handleSubmit = (event: FormEvent) => {
    event.preventDefault();
    void submit({ email: email.trim(), locale });
  };

  if (isSent) {
    return (
      <div className="flex flex-col gap-4">
        <FormBanner tone="success">{t('forgotSent', { email: email.trim() })}</FormBanner>
        <Link href="/login" className="text-sm font-medium text-teal hover:underline focus-visible:outline-2 focus-visible:outline-teal">
          {t('backToLogin')}
        </Link>
      </div>
    );
  }

  return (
    <form onSubmit={handleSubmit} className="flex flex-col gap-4" noValidate>
      {formError ? <FormBanner tone="error">{formError}</FormBanner> : null}
      <FormField
        label={t('email')}
        name="email"
        type="email"
        value={email}
        onChange={setEmail}
        error={fieldErrors.email ? t('emailInvalid') : undefined}
        placeholder={t('emailPlaceholder')}
        autoComplete="email"
        required
      />
      <div className="mt-2">
        <SubmitButton label={t('forgotSubmit')} loadingLabel={t('forgotLoading')} loading={mutation.isPending} />
      </div>
      <Link href="/login" className="text-center text-sm text-slate hover:text-foreground focus-visible:outline-2 focus-visible:outline-teal">
        {t('backToLogin')}
      </Link>
    </form>
  );
};
