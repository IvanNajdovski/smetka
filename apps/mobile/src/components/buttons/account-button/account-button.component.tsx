import { router } from 'expo-router';
import { Pressable, Text, View } from 'react-native';
import { useTranslations } from 'use-intl';

import { AppIcon } from '@/components/icons/app-icon/app-icon.component';
import { AppIconEnum } from '@/components/icons/app-icon/app-icon.types';
import { useAuth } from '@/context/auth/useAuth.hook';

// The header's way to the account, on Home, Search and List: signed out,
// a person that opens Sign in; signed in, the e-mail's first letter, to
// More, where the account and settings are
export const AccountButton = () => {
  const { isAuthenticated, isUserFailed, user } = useAuth();
  const t = useTranslations('Me');

  // the account didn't load: More says so and tries again
  const hasSession = isAuthenticated || isUserFailed;
  const initial = user?.email.charAt(0).toUpperCase();

  return (
    <Pressable
      accessibilityRole="link"
      accessibilityLabel={hasSession ? t('accountLink') : t('signIn')}
      hitSlop={6}
      onPress={() => (hasSession ? router.navigate('/me') : router.push('/login'))}
      className="active:opacity-60"
    >
      <View
        className={`h-10 w-10 items-center justify-center rounded-full border ${hasSession ? 'border-teal bg-teal-soft' : 'border-line bg-surface'}`}
      >
        {isAuthenticated && initial ? (
          <Text className="text-base font-semibold text-teal">{initial}</Text>
        ) : (
          <AppIcon name={AppIconEnum.User} token={hasSession ? 'teal' : 'foreground'} size={22} />
        )}
      </View>
    </Pressable>
  );
};
