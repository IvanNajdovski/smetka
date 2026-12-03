import { ApiError } from '@smetka/api-client';
import { loginSchema } from '@smetka/validation';
import { useState } from 'react';
import { View } from 'react-native';
import { useTranslations } from 'use-intl';

import { useLoginMutation } from '@/api/queries/auth/auth.queries';
import { ActionButton } from '@/components/buttons/action-button/action-button.component';
import { FormBanner } from '@/components/inputs/form-banner/form-banner.component';
import { FormField } from '@/components/inputs/form-field/form-field.component';
import { useAuth } from '@/context/auth/useAuth.hook';
import { useFormSubmit } from '@/hooks/use-form-submit/use-form-submit.hook';


export const LoginForm = () => {
  const { setAccessToken } = useAuth();
  const t = useTranslations('Auth');
  const loginMutation = useLoginMutation();

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');

  const { fieldErrors, formError, setFormError, submit } = useFormSubmit({
    schema: loginSchema,
    mutateAsync: loginMutation.mutateAsync,
    genericErrorMessage: t('genericError'),
    // no navigation here: RootNavigator's Stack.Protected switches to the
    // signed-in screens once the token and /auth/me are in
    onSuccess: (accessToken) => setAccessToken(accessToken),
    onError: (error) => {
      if (error instanceof ApiError && error.status === 401) {
        setFormError(t('invalidCredentials'));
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
        returnKeyType="next"
      />
      <FormField
        label={t('password')}
        value={password}
        onChange={setPassword}
        error={fieldErrors.password ? t('passwordRequired') : undefined}
        autoComplete="current-password"
        autoCapitalize="none"
        secureTextEntry
        textContentType="password"
        returnKeyType="go"
        onSubmitEditing={handleSubmit}
      />

      <ActionButton label={t('loginSubmit')} loadingLabel={t('loginLoading')} loading={loginMutation.isPending} onPress={handleSubmit} />
    </View>
  );
};
