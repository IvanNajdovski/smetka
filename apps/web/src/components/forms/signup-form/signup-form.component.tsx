'use client';

import { ApiError } from '@smetka/api-client';
import { registerSchema } from '@smetka/validation';
import { FormBanner, FormField } from '@smetka/ui';
import { useLocale, useTranslations } from 'next-intl';
import { useState, type FormEvent } from 'react';

import { useRouter } from '@/i18n/navigation';
import { useAuth } from '@/context/auth/useAuth.hook';
import { useFormSubmit } from '@/hooks/use-form-submit/use-form-submit.hook';
import { useRegisterMutation } from '@/api/queries/auth/auth.queries';
import { SubmitButton } from '@/components/buttons/submit-button/submit-button.component';
import { PasswordRevealButton } from '@/components/buttons/password-reveal-button/password-reveal-button.component';

export const SignupForm = ({ returnTo = '/' }: { returnTo?: string }) => {
  const t = useTranslations('Auth');
  const locale = useLocale() as 'mk' | 'en' | 'sq';
  const { setSession } = useAuth();
  const registerMutation = useRegisterMutation();
  const router = useRouter();

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [isPasswordShown, setIsPasswordShown] = useState(false);
  // the API said this email already has an account
  const [isEmailTaken, setIsEmailTaken] = useState(false);

  const { fieldErrors, formError, submit } = useFormSubmit({
    schema: registerSchema,
    mutateAsync: registerMutation.mutateAsync,
    genericErrorMessage: t('genericError'),
    onSuccess: (tokens) => {
      setSession(tokens);
      router.push(returnTo);
    },
    onError: (error) => {
      if (error instanceof ApiError && error.status === 409) {
        setIsEmailTaken(true);
        return true;
      }
      return false;
    },
  });

  const handleSubmit = (event: FormEvent) => {
    event.preventDefault();
    setIsEmailTaken(false);
    void submit({ email: email.trim(), password, locale });
  };

  return (
    <form onSubmit={handleSubmit} className="flex flex-col gap-4" noValidate>
      {formError ? <FormBanner tone="error">{formError}</FormBanner> : null}

      <FormField
        label={t('email')}
        name="email"
        type="email"
        value={email}
        onChange={(value) => {
          setEmail(value);
          setIsEmailTaken(false);
        }}
        error={isEmailTaken ? t('emailTaken') : fieldErrors.email ? t('emailInvalid') : undefined}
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
        error={fieldErrors.password ? t('passwordRule') : undefined}
        hint={t('passwordRule')}
        autoComplete="new-password"
        required
        trailing={<PasswordRevealButton shown={isPasswordShown} onToggle={() => setIsPasswordShown((v) => !v)} />}
      />

      <div className="mt-2">
        <SubmitButton label={t('signupSubmit')} loadingLabel={t('signupLoading')} loading={registerMutation.isPending} />
      </div>
    </form>
  );
};
