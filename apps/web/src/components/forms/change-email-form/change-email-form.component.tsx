'use client';

import { ApiError } from '@smetka/api-client';
import { changeEmailSchema } from '@smetka/validation';
import { FormBanner, FormField } from '@smetka/ui';
import { useLocale, useTranslations } from 'next-intl';
import { useState, type FormEvent } from 'react';

import { useFormSubmit } from '@/hooks/use-form-submit/use-form-submit.hook';
import { useChangeEmailMutation } from '@/api/queries/auth/auth.queries';
import { SubmitButton } from '@/components/buttons/submit-button/submit-button.component';

// Account settings: a new address. Nothing changes until the link sent to
// it is opened; then the old address gets a notice.
export const ChangeEmailForm = () => {
  const t = useTranslations('AccountSettings');
  const tAuth = useTranslations('Auth');
  const locale = useLocale() as 'mk' | 'en' | 'sq';
  const mutation = useChangeEmailMutation();

  const [newEmail, setNewEmail] = useState('');
  const [password, setPassword] = useState('');
  const [sentTo, setSentTo] = useState<string>();

  const { fieldErrors, formError, setFormError, submit } = useFormSubmit({
    schema: changeEmailSchema,
    mutateAsync: mutation.mutateAsync,
    genericErrorMessage: tAuth('genericError'),
    onSuccess: (_out, input) => {
      setSentTo(input.newEmail);
      setNewEmail('');
      setPassword('');
    },
    onError: (error) => {
      if (error instanceof ApiError && error.status === 401) {
        setFormError(t('wrongPassword'));
        return true;
      }
      if (error instanceof ApiError && error.status === 409) {
        setFormError(t('emailInUse'));
        return true;
      }
      if (error instanceof ApiError && error.status === 400) {
        setFormError(t('emailSame'));
        return true;
      }
      return false;
    },
  });

  const handleSubmit = (event: FormEvent) => {
    event.preventDefault();
    setSentTo(undefined);
    void submit({ newEmail: newEmail.trim(), password, locale });
  };

  return (
    <form onSubmit={handleSubmit} className="flex flex-col gap-4" noValidate>
      {formError ? <FormBanner tone="error">{formError}</FormBanner> : null}
      {sentTo ? <FormBanner tone="success">{t('emailChangeSent', { email: sentTo })}</FormBanner> : null}
      <FormField
        label={t('newEmail')}
        name="newEmail"
        type="email"
        value={newEmail}
        onChange={setNewEmail}
        error={fieldErrors.newEmail ? tAuth('emailInvalid') : undefined}
        autoComplete="email"
        required
      />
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
        <SubmitButton label={t('changeEmail')} loadingLabel={t('saving')} loading={mutation.isPending} />
      </div>
    </form>
  );
};
