import { router } from 'expo-router';
import { ScrollView, Text, View } from 'react-native';
import { useTranslations } from 'use-intl';

import { ActionButton } from '@/components/buttons/action-button/action-button.component';
import { DealsCarousel } from '@/components/carousels/deals-carousel/deals-carousel.component';
import { ScreenShell } from '@/components/layouts/screen-shell/screen-shell.component';
import { useAuth } from '@/context/auth/useAuth.hook';

// The shell's Home: an invitation to scan and today's promotions. Step 5 of
// docs/tasks/mobile-app.md turns it into the personal Home (deals on my
// products, this month's spending, my list).
const HomeScreen = () => {
  const { isAuthenticated } = useAuth();
  const t = useTranslations();

  return (
    <ScreenShell edges={['top']}>
      <ScrollView contentContainerClassName="gap-8 px-5 pb-8 pt-6">
        <View className="gap-2">
          <Text className="text-3xl font-semibold text-foreground">{t('Common.brand')}</Text>
          <Text className="text-base text-slate">{t('Home.greeting')}</Text>
        </View>

        <View className="gap-4 rounded-card border border-line p-5">
          <View className="gap-2">
            <Text className="text-xl font-semibold text-foreground">{t('Home.scanTitle')}</Text>
            <Text className="text-base text-slate">{t('Home.scanText')}</Text>
          </View>
          <ActionButton
            label={isAuthenticated ? t('Home.scanAction') : t('Home.signInAction')}
            onPress={() => router.push(isAuthenticated ? '/capture' : '/login')}
          />
        </View>

        <DealsCarousel />

        {isAuthenticated ? (
          <View className="gap-3">
            <ActionButton label={t('Home.receiptsAction')} variant="secondary" onPress={() => router.push('/receipts')} />
            <ActionButton label={t('Home.spendingAction')} variant="secondary" onPress={() => router.push('/spending')} />
          </View>
        ) : null}
      </ScrollView>
    </ScreenShell>
  );
};

export default HomeScreen;
