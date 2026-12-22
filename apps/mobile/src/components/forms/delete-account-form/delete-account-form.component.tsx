import { ApiError } from '@smetka/api-client';
import { deleteAccountSchema } from '@smetka/validation';
import { useEffect, useState } from 'react';
import { View } from 'react-native';
import { useTranslations } from 'use-intl';

import { useDeleteAccountMutation } from '@/api/queries/auth/auth.queries';
import { ActionButton } from '@/components/buttons/action-button/action-button.component';
import { FormBanner } from '@/components/inputs/form-banner/form-banner.component';
import { FormField } from '@/components/inputs/form-field/form-field.component';
import { useAuth } from '@/context/auth/useAuth.hook';
import { useFormSubmit } from '@/hooks/use-form-submit/use-form-submit.hook';
import { StorageServices } from '@/utils/services/storage.services';

const CONFIRM_MS = 4000;

// Deletes the account and everything in it, on the phone too (apps/web's
// delete-account-form): the password is asked again, and the button needs a
// second tap. Signing out then closes the screen (Stack.Protected).
export const DeleteAccountForm = () => {
  const { user, signOut } = useAuth();
  const t = useTranslations('AccountSettings');
  const tAuth = useTranslations('Auth');
  const mutation = useDeleteAccountMutation();

  const [password, setPassword] = useState('');
  const [isConfirming, setIsConfirming] = useState(false);

  const { fieldErrors, formError, setFormError, submit } = useFormSubmit({
    schema: deleteAccountSchema,
    mutateAsync: mutation.mutateAsync,
    genericErrorMessage: tAuth('genericError'),
    onSuccess: async () => {
      if (user) await StorageServices.closeAccount(user.id);
      await signOut();
    },
    onError: (error) => {
      const status = error instanceof ApiError ? error.status : undefined;
      if (status !== 401 && status !== 403) return false;
      setFormError(t(status === 401 ? 'wrongPassword' : 'adminDelete'));
      return true;
    },
  });

  const handlePress = () => {
    if (!isConfirming) return setIsConfirming(true);
    setIsConfirming(false);
    void submit({ password });
  };

  useEffect(() => {
    if (!isConfirming) return;
    const timer = setTimeout(() => setIsConfirming(false), CONFIRM_MS);
    return () => clearTimeout(timer);
  }, [isConfirming]);

  return (
    <View className="gap-4">
      {formError ? <FormBanner tone="error">{formError}</FormBanner> : null}
      <FormField
        label={t('confirmWithPassword')}
        value={password}
        onChange={setPassword}
        error={fieldErrors.password ? tAuth('passwordRequired') : undefined}
        autoComplete="current-password"
        autoCapitalize="none"
        secureTextEntry
        textContentType="password"
      />
      <ActionButton
        variant="danger"
        label={t(isConfirming ? 'deleteConfirm' : 'deleteAccount')}
        loading={mutation.isPending}
        disabled={!password}
        onPress={handlePress}
      />
    </View>
  );
};
