'use client';

import { ApiError } from '@smetka/api-client';
import { resetPasswordSchema } from '@smetka/validation';
import { FormBanner, FormField } from '@smetka/ui';
import { useTranslations } from 'next-intl';
import { useSearchParams } from 'next/navigation';
import { useState, type FormEvent } from 'react';

import { Link } from '@/i18n/navigation';
import { useFormSubmit } from '@/hooks/use-form-submit/use-form-submit.hook';
import { useResetPasswordMutation } from '@/api/queries/auth/auth.queries';
import { SubmitButton } from '@/components/buttons/submit-button/submit-button.component';
import { PasswordRevealButton } from '@/components/buttons/password-reveal-button/password-reveal-button.component';

// /reset-password?token=…: the new password for the emailed link. Every
// device is signed out afterwards, this one included, so it ends at Log in.
export const ResetPasswordForm = () => {
  const t = useTranslations('Auth');
  const token = useSearchParams().get('token') ?? '';
  const mutation = useResetPasswordMutation();

  const [password, setPassword] = useState('');
  const [isPasswordShown, setIsPasswordShown] = useState(false);
  const [isDone, setIsDone] = useState(false);

  const { fieldErrors, formError, setFormError, submit } = useFormSubmit({
    schema: resetPasswordSchema,
    mutateAsync: mutation.mutateAsync,
    genericErrorMessage: t('genericError'),
    onSuccess: () => setIsDone(true),
    onError: (error) => {
      if (error instanceof ApiError && error.status === 400) {
        setFormError(t('linkExpired'));
        return true;
      }
      return false;
    },
  });

  const handleSubmit = (event: FormEvent) => {
    event.preventDefault();
    void submit({ token, password });
  };

  if (!token) return <FormBanner tone="error">{t('linkExpired')}</FormBanner>;

  if (isDone) {
    return (
      <div className="flex flex-col gap-4">
        <FormBanner tone="success">{t('resetDone')}</FormBanner>
        <Link href="/login" className="text-sm font-medium text-teal hover:underline focus-visible:outline-2 focus-visible:outline-teal">
          {t('tabLogin')}
        </Link>
      </div>
    );
  }

  return (
    <form onSubmit={handleSubmit} className="flex flex-col gap-4" noValidate>
      {formError ? (
        <FormBanner tone="error">
          {formError}{' '}
          <Link href="/forgot-password" className="font-medium underline">
            {t('askNewLink')}
          </Link>
        </FormBanner>
      ) : null}
      <FormField
        label={t('newPassword')}
        name="password"
        type={isPasswordShown ? 'text' : 'password'}
        value={password}
        onChange={setPassword}
        error={fieldErrors.password ? t('passwordRule') : undefined}
        hint={t('passwordRule')}
        autoComplete="new-password"
        required
        trailing={<PasswordRevealButton shown={isPasswordShown} onToggle={() => setIsPasswordShown((v) => !v)} />}
      />
      <div className="mt-2">
        <SubmitButton label={t('resetSubmit')} loadingLabel={t('resetLoading')} loading={mutation.isPending} />
      </div>
    </form>
  );
};
