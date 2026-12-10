'use client';

import { ApiError } from '@smetka/api-client';
import { deleteAccountSchema } from '@smetka/validation';
import { FormBanner, FormField } from '@smetka/ui';
import { useQueryClient } from '@tanstack/react-query';
import { useLocale, useTranslations } from 'next-intl';
import { useState, type FormEvent } from 'react';

import { getPathname } from '@/i18n/navigation';
import { useAuth } from '@/context/auth/useAuth.hook';
import { useFormSubmit } from '@/hooks/use-form-submit/use-form-submit.hook';
import { useDeleteAccountMutation } from '@/api/queries/auth/auth.queries';
import { ConfirmButton } from '@/components/buttons/confirm-button/confirm-button.component';

// Account settings: deletes the account and everything in it. The password
// is asked again, and the button needs a second tap.
export const DeleteAccountForm = () => {
  const t = useTranslations('AccountSettings');
  const tAuth = useTranslations('Auth');
  const { signOut } = useAuth();
  const queryClient = useQueryClient();
  const locale = useLocale();
  const mutation = useDeleteAccountMutation();

  const [password, setPassword] = useState('');

  const { fieldErrors, formError, setFormError, submit } = useFormSubmit({
    schema: deleteAccountSchema,
    mutateAsync: mutation.mutateAsync,
    genericErrorMessage: tAuth('genericError'),
    // a full load of the home page: a client-side push would lose the race
    // with the account page's own "logged out, go to Log in"
    onSuccess: () => {
      signOut();
      queryClient.clear();
      window.location.assign(getPathname({ href: '/', locale }));
    },
    onError: (error) => {
      if (error instanceof ApiError && error.status === 401) {
        setFormError(t('wrongPassword'));
        return true;
      }
      return false;
    },
  });

  const handleSubmit = (event?: FormEvent) => {
    event?.preventDefault();
    void submit({ password });
  };

  return (
    <form onSubmit={handleSubmit} className="flex flex-col gap-4" noValidate>
      {formError ? <FormBanner tone="error">{formError}</FormBanner> : null}
      <FormField
        label={t('confirmWithPassword')}
        name="password"
        type="password"
        value={password}
        onChange={setPassword}
        error={fieldErrors.password ? tAuth('passwordRequired') : undefined}
        autoComplete="current-password"
        required
      />
      <div>
        <ConfirmButton confirmLabel={t('deleteConfirm')} onConfirm={() => handleSubmit()} disabled={mutation.isPending || !password}>
          {t('deleteAccount')}
        </ConfirmButton>
      </div>
    </form>
  );
};
