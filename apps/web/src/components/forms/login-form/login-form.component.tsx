'use client';

import { ApiError } from '@smetka/api-client';
import { loginSchema } from '@smetka/validation';
import { FormBanner, FormField } from '@smetka/ui';
import { useTranslations } from 'next-intl';
import { useState, type FormEvent } from 'react';

import { Link, useRouter } from '@/i18n/navigation';
import { useAuth } from '@/context/auth/useAuth.hook';
import { useFormSubmit } from '@/hooks/use-form-submit/use-form-submit.hook';
import { useLoginMutation } from '@/api/queries/auth/auth.queries';
import { SubmitButton } from '@/components/buttons/submit-button/submit-button.component';
import { PasswordRevealButton } from '@/components/buttons/password-reveal-button/password-reveal-button.component';

export const LoginForm = ({ returnTo = '/' }: { returnTo?: string }) => {
  const t = useTranslations('Auth');
  const { setSession } = useAuth();
  const loginMutation = useLoginMutation();
  const router = useRouter();

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [isPasswordShown, setIsPasswordShown] = useState(false);

  const { fieldErrors, formError, setFormError, submit } = useFormSubmit({
    schema: loginSchema,
    mutateAsync: loginMutation.mutateAsync,
    genericErrorMessage: t('genericError'),
    onSuccess: (tokens) => {
      setSession(tokens);
      router.push(returnTo);
    },
    onError: (error) => {
      if (error instanceof ApiError && error.status === 401) {
        setFormError(t('invalidCredentials'));
        return true;
      }
      if (error instanceof ApiError && error.status === 403) {
        setFormError(t('accountDisabled'));
        return true;
      }
      if (error instanceof ApiError && error.status === 429) {
        setFormError(t('tooManyAttempts'));
        return true;
      }
      return false;
    },
  });

  const handleSubmit = (event: FormEvent) => {
    event.preventDefault();
    void submit({ email: email.trim(), password });
  };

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
      <FormField
        label={t('password')}
        name="password"
        type={isPasswordShown ? 'text' : 'password'}
        value={password}
        onChange={setPassword}
        error={fieldErrors.password ? t('passwordRequired') : undefined}
        autoComplete="current-password"
        required
        trailing={<PasswordRevealButton shown={isPasswordShown} onToggle={() => setIsPasswordShown((v) => !v)} />}
      />
      <Link
        href="/forgot-password"
        className="-mt-2 self-end text-sm text-teal hover:underline focus-visible:outline-2 focus-visible:outline-teal"
      >
        {t('forgotLink')}
      </Link>

      <div className="mt-2">
        <SubmitButton label={t('loginSubmit')} loadingLabel={t('loginLoading')} loading={loginMutation.isPending} />
      </div>
    </form>
  );
};
