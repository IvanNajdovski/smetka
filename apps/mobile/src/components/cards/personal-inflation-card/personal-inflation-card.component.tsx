import { Pressable, Text, View } from 'react-native';
import { signedPct } from '@smetka/api-client';
import { useTranslations } from 'use-intl';

import { ChainInflationRow } from '@/components/cards/chain-inflation-row/chain-inflation-row.component';
import { useLocale } from '@/context/locale/useLocale.hook';

import type { IPersonalInflationCardProps } from './personal-inflation-card.types';

// Home's personal inflation: the user's own basket (their receipts' products,
// same quantities, same chains) today against 3, 6 and 12 months ago.
// Dearer is danger, cheaper teal (theming.md). Below it, the same products at
// up to three single chains; the rest is on /inflation.
export const PersonalInflationCard = ({ points, picks, onSeeAll }: IPersonalInflationCardProps) => {
  const { locale } = useLocale();
  const t = useTranslations('Home');
  const tInflation = useTranslations('Inflation');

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
              {signedPct(point.changePct, locale)}
            </Text>
            <Text className="text-xs text-slate">{t('inflationPeriod', { months: point.months })}</Text>
          </View>
        ))}
      </View>
      {picks.length > 0 ? (
        <View className="gap-3 border-t border-line pt-4">
          <View>
            <Text accessibilityRole="header" className="text-base font-semibold text-foreground">
              {tInflation('onlyAt')}
            </Text>
            {/* one period only: the figure above already says it */}
            {points.length > 1 ? (
              <Text className="text-xs text-slate">{tInflation('periodAgo', { months: picks[0].period.months })}</Text>
            ) : null}
          </View>
          {picks.map(({ chain, period, reason }) => (
            <ChainInflationRow key={chain.chainId} chain={chain} period={period} reason={reason} />
          ))}
          <Pressable accessibilityRole="link" hitSlop={10} onPress={onSeeAll} className="self-start active:opacity-60">
            <Text className="text-sm font-medium text-teal">{tInflation('seeAll')} →</Text>
          </Pressable>
        </View>
      ) : null}
    </View>
  );
};
