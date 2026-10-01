'use client';

import { ApiError } from '@smetka/api-client';
import { registerSchema } from '@smetka/validation';
import { useRouter } from 'next/navigation';
import { useState, type FormEvent } from 'react';

import { useAuth } from '@/context/auth/useAuth.hook';
import { useFormSubmit } from '@/hooks/use-form-submit/use-form-submit.hook';
import { useRegisterMutation } from '@/api/queries/auth/auth.queries';

import { SubmitButton } from '@/components/buttons/submit-button/submit-button.component';
import { FormBanner } from '@/components/inputs/form-banner/form-banner.component';
import { FormField } from '@/components/inputs/form-field/form-field.component';
import { SIGNUP_EMAIL_TAKEN_MESSAGE, SIGNUP_GENERIC_ERROR_MESSAGE } from './signup-form.constants';

export const SignupForm = () => {
  const { setAccessToken } = useAuth();
  const registerMutation = useRegisterMutation();
  const router = useRouter();

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');

  const { fieldErrors, setFieldErrors, formError, submit } = useFormSubmit({
    schema: registerSchema,
    mutateAsync: registerMutation.mutateAsync,
    genericErrorMessage: SIGNUP_GENERIC_ERROR_MESSAGE,
    onSuccess: (accessToken) => {
      setAccessToken(accessToken);
      router.push('/');
    },
    onError: (error) => {
      if (error instanceof ApiError && error.status === 409) {
        setFieldErrors((current) => ({ ...current, email: SIGNUP_EMAIL_TAKEN_MESSAGE }));
        return true;
      }
      return false;
    },
  });

  const handleSubmit = (event: FormEvent) => {
    event.preventDefault();
    void submit({ email, password });
  };

  return (
    <form onSubmit={handleSubmit} className="flex flex-col gap-4" noValidate>
      {formError ? <FormBanner tone="error">{formError}</FormBanner> : null}

      <FormField
        label="Email"
        name="email"
        type="email"
        value={email}
        onChange={setEmail}
        error={fieldErrors.email}
        autoComplete="email"
        required
      />
      <FormField
        label="Password"
        name="password"
        type="password"
        value={password}
        onChange={setPassword}
        error={fieldErrors.password}
        autoComplete="new-password"
        required
      />

      <SubmitButton label="Create account" loadingLabel="Creating account…" loading={registerMutation.isPending} />
    </form>
  );
};
