import { usePhoneSettings, useUserSettings } from '@/api/queries/user-settings/user-settings.queries';
import { router } from 'expo-router';
import { Pressable, Text, View } from 'react-native';
import { useTranslations } from 'use-intl';

import { SegmentedControl } from '@/components/inputs/segmented-control/segmented-control.component';
import { NotificationSettings } from '@/components/layouts/notification-settings/notification-settings.component';
import { useAuth } from '@/context/auth/useAuth.hook';
import { APP_LOCALES } from '@/context/locale/Locale.context.constants';
import { useLocale } from '@/context/locale/useLocale.hook';
import { ThemeEnum } from '@/context/theme/Theme.context.types';
import { useTheme } from '@/context/theme/useTheme.hook';

import { LANGUAGE_NAMES, ThemeChoiceEnum } from './app-settings.constants';

export const AppSettings = () => {
  const { isAuthenticated } = useAuth();
  const { locale, setLocale } = useLocale();
  const { theme, isUserChoice, setTheme, resetTheme } = useTheme();
  const t = useTranslations('Me');

  const { town, favourites, busy, error, update } = useUserSettings();
  const canImport = isAuthenticated && !busy && !error && !town && !favourites.length;
  const { data: phone } = usePhoneSettings(canImport);
  // Favourites and town go in two saves, so a town that no longer has stores can't block the favourites.
  const importPhone = ({ town: phoneTown, favoriteChainIds }: { town: string | null; favoriteChainIds: string[] }) => {
    if (favoriteChainIds.length) update({ favoriteChainIds });
    if (phoneTown) update({ town: phoneTown });
  };

  const themeChoice = !isUserChoice
    ? ThemeChoiceEnum.System
    : theme === ThemeEnum.Dark
      ? ThemeChoiceEnum.Dark
      : ThemeChoiceEnum.Light;

  const handleThemeChange = (choice: ThemeChoiceEnum) => {
    if (choice === ThemeChoiceEnum.System) resetTheme();
    else setTheme(choice === ThemeChoiceEnum.Dark ? ThemeEnum.Dark : ThemeEnum.Light);
  };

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
      {error ? <Text className="text-danger">{t('settingsError')}</Text> : null}
      {canImport && phone && (phone.town || phone.favoriteChainIds.length > 0) ? (
        <Pressable accessibilityRole="button" onPress={() => importPhone(phone)} className="py-2">
          <Text className="font-medium text-teal">{t('importPhone')}</Text>
        </Pressable>
      ) : null}
    </View>
  );
};
