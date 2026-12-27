import { router } from 'expo-router';
import { KeyboardAvoidingView, Platform, Pressable, ScrollView, Text, View } from 'react-native';
import { useTranslations } from 'use-intl';

import { RegisterForm } from '@/components/forms/register-form/register-form.component';
import { AccountBenefitList } from '@/components/lists/account-benefit-list/account-benefit-list.component';
import { ScreenShell } from '@/components/layouts/screen-shell/screen-shell.component';
import { RECEIPTS_ENABLED } from '@/utils/constants/features.constants';

const RegisterScreen = () => {
  const t = useTranslations();

  return (
    <ScreenShell>
      <View className="px-5 py-3">
        <Pressable accessibilityRole="button" onPress={() => (router.canGoBack() ? router.back() : router.replace('/'))} hitSlop={8} className="self-start">
          <Text className="text-base text-teal">{t('Common.close')}</Text>
        </Pressable>
      </View>
      <KeyboardAvoidingView className="flex-1" behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <ScrollView contentContainerClassName="flex-grow justify-center gap-8 px-6 py-10" keyboardShouldPersistTaps="handled">
          <View className="gap-2">
            <Text className="text-sm font-medium uppercase tracking-wide text-teal">{t('Common.brand')}</Text>
            <Text className="text-3xl font-semibold text-foreground">{t('Auth.signupTitle')}</Text>
            <Text className="text-base text-slate">{t(RECEIPTS_ENABLED ? 'Auth.signupSubtitleReceipts' : 'Auth.signupSubtitle')}</Text>
          </View>
          <AccountBenefitList />
          <RegisterForm />
          <Pressable accessibilityRole="link" onPress={() => router.replace('/login')} hitSlop={8}>
            <Text className="text-center text-base text-teal">{t('Auth.haveAccount')}</Text>
          </Pressable>
        </ScrollView>
      </KeyboardAvoidingView>
    </ScreenShell>
  );
};

export default RegisterScreen;
