'use client';

import { ApiError } from '@smetka/api-client';
import { changePasswordSchema } from '@smetka/validation';
import { FormBanner, FormField } from '@smetka/ui';
import { useTranslations } from 'next-intl';
import { useState, type FormEvent } from 'react';

import { useAuth } from '@/context/auth/useAuth.hook';
import { useFormSubmit } from '@/hooks/use-form-submit/use-form-submit.hook';
import { useChangePasswordMutation } from '@/api/queries/auth/auth.queries';
import { SubmitButton } from '@/components/buttons/submit-button/submit-button.component';

// Account settings: a new password. Other devices are signed out; this one
// keeps going with the new login the API sends back.
export const ChangePasswordForm = () => {
  const t = useTranslations('AccountSettings');
  const tAuth = useTranslations('Auth');
  const { setSession } = useAuth();
  const mutation = useChangePasswordMutation();

  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [isDone, setIsDone] = useState(false);

  const { fieldErrors, formError, setFormError, submit } = useFormSubmit({
    schema: changePasswordSchema,
    mutateAsync: mutation.mutateAsync,
    genericErrorMessage: tAuth('genericError'),
    onSuccess: (tokens) => {
      setSession(tokens);
      setCurrentPassword('');
      setNewPassword('');
      setIsDone(true);
    },
    onError: (error) => {
      if (error instanceof ApiError && error.status === 401) {
        setFormError(t('wrongPassword'));
        return true;
      }
      return false;
    },
  });

  const handleSubmit = (event: FormEvent) => {
    event.preventDefault();
    setIsDone(false);
    void submit({ currentPassword, newPassword });
  };

  return (
    <form onSubmit={handleSubmit} className="flex flex-col gap-4" noValidate>
      {formError ? <FormBanner tone="error">{formError}</FormBanner> : null}
      {isDone ? <FormBanner tone="success">{t('passwordChanged')}</FormBanner> : null}
      <FormField
        label={t('currentPassword')}
        name="currentPassword"
        type="password"
        value={currentPassword}
        onChange={setCurrentPassword}
        error={fieldErrors.currentPassword ? tAuth('passwordRequired') : undefined}
        autoComplete="current-password"
        required
      />
      <FormField
        label={tAuth('newPassword')}
        name="newPassword"
        type="password"
        value={newPassword}
        onChange={setNewPassword}
        error={fieldErrors.newPassword ? tAuth('passwordRule') : undefined}
        hint={tAuth('passwordRule')}
        autoComplete="new-password"
        required
      />
      <div>
        <SubmitButton label={t('changePassword')} loadingLabel={t('saving')} loading={mutation.isPending} />
      </div>
    </form>
  );
};
