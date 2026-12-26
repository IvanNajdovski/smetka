import { router } from 'expo-router';
import { Pressable, Text, View } from 'react-native';
import { useTranslations } from 'use-intl';

import { useUnreadNotificationsCount } from '@/api/queries/notifications/notifications.queries';
import { AccountAvatar } from '@/components/indicators/account-avatar/account-avatar.component';

// The header's way to Profile (the account and the settings), on every tab,
// signed in or not, with the count of unread notifications on it. When the account didn't load, Profile says so and tries again
export const AccountButton = () => {
  const t = useTranslations();
  const unread = useUnreadNotificationsCount();

  return (
    <Pressable
      accessibilityRole="link"
      accessibilityLabel={
        unread > 0 ? `${t('Me.accountLink')}. ${t('Notifications.count', { n: unread })}` : t('Me.accountLink')
      }
      hitSlop={6}
      onPress={() => router.push('/profile')}
      className="active:opacity-60"
    >
      <AccountAvatar />
      {unread > 0 ? (
        <View className="absolute -right-1.5 -top-1.5 h-5 min-w-5 items-center justify-center rounded-full border border-background bg-danger px-1">
          <Text maxFontSizeMultiplier={1} className="text-[11px] font-semibold leading-[14px] text-background">
            {unread > 99 ? '99+' : unread}
          </Text>
        </View>
      ) : null}
    </Pressable>
  );
};
