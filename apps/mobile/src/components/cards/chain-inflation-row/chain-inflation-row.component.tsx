import { Text, View } from 'react-native';
import { signedPct } from '@smetka/api-client';
import { useTranslations } from 'use-intl';

import { ChainLogo } from '@/components/indicators/chain-logo/chain-logo.component';
import { useLocale } from '@/context/locale/useLocale.hook';
import { formatDenars } from '@/utils/helpers/format.helpers';

import type { IChainInflationRowProps } from './chain-inflation-row.types';

// One chain of "If you shopped only at…": how much the user's products rose
// there. The full screen adds what that rests on and what they cost there,
// since the chain that rose least isn't always the cheapest.
export const ChainInflationRow = ({ chain, period, reason, totalProducts }: IChainInflationRowProps) => {
  const { locale } = useLocale();
  const t = useTranslations('Inflation');
  const isDetail = totalProducts !== undefined;
  const label = reason ? t(reason) : isDetail && chain.isUsual ? t('usual') : undefined;
  const tone = !period || period.changePct === 0 ? 'text-foreground' : period.changePct > 0 ? 'text-danger' : 'text-teal';

  return (
    <View accessible className="gap-1.5">
      <View className="flex-row items-center gap-3">
        <ChainLogo chain={chain} size={28} />
        <View className="flex-1">
          <Text numberOfLines={1} className="text-base font-medium text-foreground">
            {chain.name}
          </Text>
          {label ? <Text className="text-xs text-slate">{label}</Text> : null}
        </View>
        {period ? (
          <Text className={`text-lg font-semibold ${tone}`}>{signedPct(period.changePct, locale)}</Text>
        ) : (
          <Text className="shrink text-right text-xs text-slate">{t('noHistory')}</Text>
        )}
      </View>
      {isDetail && period ? (
        <Text className="text-xs leading-5 text-slate">
          {t('found', { found: period.products, total: totalProducts })}
          {period.totalUsual > 0
            ? `. ${t('cost', { here: formatDenars(period.totalHere, locale), usual: formatDenars(period.totalUsual, locale) })}`
            : null}
        </Text>
      ) : null}
    </View>
  );
};
