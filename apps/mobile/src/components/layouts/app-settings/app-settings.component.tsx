import { router, useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import { Pressable, Text, View } from 'react-native';
import { useTranslations } from 'use-intl';

import { SegmentedControl } from '@/components/inputs/segmented-control/segmented-control.component';
import { NotificationSettings } from '@/components/layouts/notification-settings/notification-settings.component';
import { useAuth } from '@/context/auth/useAuth.hook';
import { APP_LOCALES } from '@/context/locale/Locale.context.constants';
import { useLocale } from '@/context/locale/useLocale.hook';
import { ThemeEnum } from '@/context/theme/Theme.context.types';
import { useTheme } from '@/context/theme/useTheme.hook';
import { SHOP_TOWN_STORAGE_KEY } from '@/utils/constants/storage.constants';
import { StorageServices } from '@/utils/services/storage.services';

import { LANGUAGE_NAMES, ThemeChoiceEnum } from './app-settings.constants';

// Me > Settings: language, theme, notifications (signed in) and town, saved on the phone. The town is
// the one "Where to buy" falls back to (picked on /town).
export const AppSettings = () => {
  const { isAuthenticated } = useAuth();
  const { locale, setLocale } = useLocale();
  const { theme, isUserChoice, setTheme, resetTheme } = useTheme();
  const t = useTranslations('Me');

  const [town, setTown] = useState<string>();

  const themeChoice = !isUserChoice
    ? ThemeChoiceEnum.System
    : theme === ThemeEnum.Dark
      ? ThemeChoiceEnum.Dark
      : ThemeChoiceEnum.Light;

  const handleThemeChange = (choice: ThemeChoiceEnum) => {
    if (choice === ThemeChoiceEnum.System) resetTheme();
    else setTheme(choice === ThemeChoiceEnum.Dark ? ThemeEnum.Dark : ThemeEnum.Light);
  };

  // read again whenever Me shows (the town screen or the plan may change it)
  useFocusEffect(
    useCallback(() => {
      void StorageServices.get<string>(SHOP_TOWN_STORAGE_KEY).then((saved) => setTown(saved ?? undefined));
    }, []),
  );

  return (
    <View className="gap-4">
      <Text accessibilityRole="header" className="text-lg font-semibold text-foreground">
        {t('settings')}
      </Text>
      <View className="gap-2">
        <Text className="text-sm text-slate">{t('language')}</Text>
        <SegmentedControl
          label={t('language')}
          options={APP_LOCALES.map((value) => ({ value, label: LANGUAGE_NAMES[value] }))}
          value={locale}
          onChange={setLocale}
        />
      </View>
      <View className="gap-2">
        <Text className="text-sm text-slate">{t('theme')}</Text>
        <SegmentedControl
          label={t('theme')}
          options={[
            { value: ThemeChoiceEnum.System, label: t('themeSystem') },
            { value: ThemeChoiceEnum.Light, label: t('themeLight') },
            { value: ThemeChoiceEnum.Dark, label: t('themeDark') },
          ]}
          value={themeChoice}
          onChange={handleThemeChange}
        />
      </View>
      {isAuthenticated ? <NotificationSettings /> : null}
      <Pressable
        accessibilityRole="button"
        onPress={() => router.push('/town')}
        className="flex-row items-center justify-between rounded-card border border-line px-4 py-4 active:bg-surface"
      >
        <Text className="text-base text-foreground">{t('town')}</Text>
        <Text className="text-base text-slate">
          {town ?? t('townNone')} ›
        </Text>
      </Pressable>
    </View>
  );
};
