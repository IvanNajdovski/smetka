import { useTranslations } from 'use-intl';

import { ThemeEnum } from '@/context/theme/Theme.context.types';
import { useTheme } from '@/context/theme/useTheme.hook';

import { ThemeChoiceEnum } from './use-theme-choice.types';

// The theme as a pick of three: Profile shows it, Settings > Theme changes it
export const useThemeChoice = () => {
  const { theme, isUserChoice, setTheme, resetTheme } = useTheme();
  const t = useTranslations('Me');

  const options = [
    { value: ThemeChoiceEnum.System, label: t('themeSystem') },
    { value: ThemeChoiceEnum.Light, label: t('themeLight') },
    { value: ThemeChoiceEnum.Dark, label: t('themeDark') },
  ];
  const choice = !isUserChoice
    ? ThemeChoiceEnum.System
    : theme === ThemeEnum.Dark
      ? ThemeChoiceEnum.Dark
      : ThemeChoiceEnum.Light;
  const setChoice = (next: ThemeChoiceEnum) => {
    if (next === ThemeChoiceEnum.System) resetTheme();
    else setTheme(next === ThemeChoiceEnum.Dark ? ThemeEnum.Dark : ThemeEnum.Light);
  };

  return { options, choice, setChoice };
};
