import { router } from 'expo-router';
import { Pressable, ScrollView, Text, View } from 'react-native';
import { useTranslations } from 'use-intl';

import { ActionButton } from '@/components/buttons/action-button/action-button.component';
import { AppSettings } from '@/components/layouts/app-settings/app-settings.component';
import { ScreenShell } from '@/components/layouts/screen-shell/screen-shell.component';
import { useAuth } from '@/context/auth/useAuth.hook';
import { usePush } from '@/context/push/usePush.hook';

const MeScreen = () => {
  const { isAuthenticated, user, clearAccessToken } = useAuth();
  const { forgetAccount } = usePush();
  const t = useTranslations('Me');

  const links = [
    { label: t('followed'), onPress: () => router.push('/followed') },
    { label: t('receipts'), onPress: () => router.push('/receipts') },
    { label: t('spending'), onPress: () => router.push('/spending') },
  ];

  return (
    <ScreenShell title={t('title')} edges={['top']}>
      <ScrollView contentContainerClassName="gap-8 px-5 pb-8">
        {isAuthenticated ? (
          <View className="gap-3">
            <Text className="text-sm text-slate">{t('signedInAs', { email: user?.email ?? '' })}</Text>
            <View className="rounded-card border border-line">
              {links.map((link, index) => (
                <Pressable
                  key={link.label}
                  accessibilityRole="button"
                  onPress={link.onPress}
                  className={`flex-row items-center justify-between px-4 py-4 active:bg-surface ${index > 0 ? 'border-t border-line' : ''}`}
                >
                  <Text className="text-base text-foreground">{link.label}</Text>
                  <Text className="text-base text-slate">›</Text>
                </Pressable>
              ))}
            </View>
          </View>
        ) : (
          <View className="gap-4">
            <View className="gap-1">
              <Text className="text-lg font-semibold text-foreground">{t('signedOutTitle')}</Text>
              <Text className="text-base text-slate">{t('signedOutText')}</Text>
            </View>
            <ActionButton label={t('signIn')} onPress={() => router.push('/login')} />
            <ActionButton label={t('createAccount')} variant="secondary" onPress={() => router.push('/register')} />
          </View>
        )}

        <AppSettings />

        {isAuthenticated ? (
          <ActionButton label={t('signOut')} variant="secondary" onPress={() => {
              // this account stops getting notifications on this phone
              void forgetAccount().finally(() => void clearAccessToken());
            }} />
        ) : null}
      </ScrollView>
    </ScreenShell>
  );
};

export default MeScreen;
