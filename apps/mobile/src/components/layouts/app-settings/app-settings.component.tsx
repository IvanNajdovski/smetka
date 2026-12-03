import { Text, View } from 'react-native';
import { useTranslations } from 'use-intl';

import { SegmentedControl } from '@/components/inputs/segmented-control/segmented-control.component';
import { APP_LOCALES } from '@/context/locale/Locale.context.constants';
import { useLocale } from '@/context/locale/useLocale.hook';
import { ThemeEnum } from '@/context/theme/Theme.context.types';
import { useTheme } from '@/context/theme/useTheme.hook';

import { LANGUAGE_NAMES, ThemeChoiceEnum } from './app-settings.constants';

// Me > Settings: language and theme, saved on the phone. Town comes with
// "where to buy" (step 3 of docs/tasks/mobile-app.md).
export const AppSettings = () => {
  const { locale, setLocale } = useLocale();
  const { theme, isUserChoice, setTheme, resetTheme } = useTheme();
  const t = useTranslations('Me');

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
    </View>
  );
};
