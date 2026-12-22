import { View } from 'react-native';
import { useTranslations } from 'use-intl';

import { ActionButton } from '@/components/buttons/action-button/action-button.component';
import { FormBanner } from '@/components/inputs/form-banner/form-banner.component';
import { useAuth } from '@/context/auth/useAuth.hook';

// Signed in, but the account didn't load (isUserFailed): asks again with the
// session the phone has, no password needed
export const AccountError = () => {
  const { retryUser, isUserRetrying } = useAuth();
  const t = useTranslations();

  return (
    <View className="gap-3">
      <FormBanner tone="error">{t('Me.accountError')}</FormBanner>
      <ActionButton variant="secondary" label={t('Search.retry')} onPress={retryUser} loading={isUserRetrying} />
    </View>
  );
};
