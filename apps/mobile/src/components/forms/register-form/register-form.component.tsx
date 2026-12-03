import { ApiError } from '@smetka/api-client';
import { registerSchema } from '@smetka/validation';
import { useState } from 'react';
import { View } from 'react-native';
import { useTranslations } from 'use-intl';

import { useRegisterMutation } from '@/api/queries/auth/auth.queries';
import { ActionButton } from '@/components/buttons/action-button/action-button.component';
import { FormBanner } from '@/components/inputs/form-banner/form-banner.component';
import { FormField } from '@/components/inputs/form-field/form-field.component';
import { useAuth } from '@/context/auth/useAuth.hook';
import { useFormSubmit } from '@/hooks/use-form-submit/use-form-submit.hook';


export const RegisterForm = () => {
  const { setAccessToken } = useAuth();
  const t = useTranslations('Auth');
  const registerMutation = useRegisterMutation();

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');

  const { fieldErrors, formError, setFormError, submit } = useFormSubmit({
    schema: registerSchema,
    mutateAsync: registerMutation.mutateAsync,
    genericErrorMessage: t('genericError'),
    onSuccess: (accessToken) => setAccessToken(accessToken),
    onError: (error) => {
      if (error instanceof ApiError && error.status === 409) {
        setFormError(t('emailTaken'));
        return true;
      }
      return false;
    },
  });

  const handleSubmit = () => {
    void submit({ email: email.trim(), password });
  };

  return (
    <View className="gap-4">
      {formError ? <FormBanner tone="error">{formError}</FormBanner> : null}

      <FormField
        label={t('email')}
        value={email}
        onChange={setEmail}
        error={fieldErrors.email ? t('emailInvalid') : undefined}
        autoComplete="email"
        autoCapitalize="none"
        keyboardType="email-address"
        textContentType="emailAddress"
      />
      <FormField
        label={t('passwordWithRule')}
        value={password}
        onChange={setPassword}
        error={fieldErrors.password ? t('passwordRule') : undefined}
        autoComplete="new-password"
        autoCapitalize="none"
        secureTextEntry
        textContentType="newPassword"
        onSubmitEditing={handleSubmit}
      />

      <ActionButton
        label={t('signupSubmit')}
        loadingLabel={t('signupLoading')}
        loading={registerMutation.isPending}
        onPress={handleSubmit}
      />
    </View>
  );
};
