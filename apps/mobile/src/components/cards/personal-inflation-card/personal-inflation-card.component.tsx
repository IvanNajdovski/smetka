import { Text, View } from 'react-native';
import { useTranslations } from 'use-intl';

import { useLocale } from '@/context/locale/useLocale.hook';

import type { IPersonalInflationCardProps } from './personal-inflation-card.types';

// Home's personal inflation: the user's own basket (their receipts' products,
// same quantities, same chains) today against 3, 6 and 12 months ago.
// Dearer is danger, cheaper teal (theming.md).
export const PersonalInflationCard = ({ points }: IPersonalInflationCardProps) => {
  const { locale } = useLocale();
  const t = useTranslations('Home');

  return (
    <View className="gap-3 rounded-card border border-line p-5">
      <View className="gap-1">
        <Text accessibilityRole="header" className="text-xl font-semibold text-foreground">
          {t('inflationTitle')}
        </Text>
        <Text className="text-sm text-slate">{t('inflationText')}</Text>
      </View>
      <View className="flex-row gap-3">
        {points.map((point) => (
          <View key={point.months} className="flex-1 gap-1">
            <Text
              className={`text-2xl font-semibold ${point.changePct > 0 ? 'text-danger' : point.changePct < 0 ? 'text-teal' : 'text-foreground'}`}
            >
              {point.changePct > 0 ? '+' : ''}
              {point.changePct.toLocaleString(locale)}%
            </Text>
            <Text className="text-xs text-slate">{t('inflationPeriod', { months: point.months })}</Text>
          </View>
        ))}
      </View>
    </View>
  );
};
