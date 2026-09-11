'use client';

import { ApiError } from '@smetka/api-client';
import { loginSchema } from '@smetka/validation';
import { useRouter } from 'next/navigation';
import { useState, type FormEvent } from 'react';

import { useAuth } from '@/context/auth/useAuth.hook';
import { useFormSubmit } from '@/hooks/use-form-submit/use-form-submit.hook';
import { useLoginMutation } from '@/api/queries/auth/auth.queries';

import { SubmitButton } from '@/components/buttons/submit-button/submit-button.component';
import { FormBanner } from '@/components/inputs/form-banner/form-banner.component';
import { FormField } from '@/components/inputs/form-field/form-field.component';
import { LOGIN_GENERIC_ERROR_MESSAGE, LOGIN_INVALID_CREDENTIALS_MESSAGE } from './login-form.constants';

export const LoginForm = () => {
  const { setAccessToken } = useAuth();
  const loginMutation = useLoginMutation();
  const router = useRouter();

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');

  const { fieldErrors, formError, setFormError, submit } = useFormSubmit({
    schema: loginSchema,
    mutateAsync: loginMutation.mutateAsync,
    genericErrorMessage: LOGIN_GENERIC_ERROR_MESSAGE,
    onSuccess: (accessToken) => {
      setAccessToken(accessToken);
      router.push('/');
    },
    onError: (error) => {
      if (error instanceof ApiError && error.status === 401) {
        setFormError(LOGIN_INVALID_CREDENTIALS_MESSAGE);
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
        autoComplete="current-password"
        required
      />

      <SubmitButton label="Sign in" loadingLabel="Signing in…" loading={loginMutation.isPending} />
    </form>
  );
};
