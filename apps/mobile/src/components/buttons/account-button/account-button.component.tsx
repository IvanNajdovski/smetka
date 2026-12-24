import { router } from 'expo-router';
import { Pressable } from 'react-native';
import { useTranslations } from 'use-intl';

import { AccountAvatar } from '@/components/indicators/account-avatar/account-avatar.component';

// The header's way to Profile (the account and the settings), on every tab,
// signed in or not. When the account didn't load, Profile says so and tries again
export const AccountButton = () => {
  const t = useTranslations('Me');

  return (
    <Pressable
      accessibilityRole="link"
      accessibilityLabel={t('accountLink')}
      hitSlop={6}
      onPress={() => router.push('/profile')}
      className="active:opacity-60"
    >
      <AccountAvatar />
    </Pressable>
  );
};
