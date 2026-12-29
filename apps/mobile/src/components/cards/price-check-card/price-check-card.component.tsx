import { PriceRecordEnum, PriceVerdictEnum, type IProductPriceCheck } from '@smetka/shared-types';
import { Text, View } from 'react-native';
import { useTranslations } from 'use-intl';

import { useLocale } from '@/context/locale/useLocale.hook';
import { usePriceRecordLabel } from '@/hooks/use-price-record-label/use-price-record-label.hook';
import { formatDenars } from '@/utils/helpers/format.helpers';

interface IProps {
  check: IProductPriceCheck;
}
// "Is this a good price?": today's lowest price against the last 30 days,
// with where it falls between the lowest and the highest of them. A longer
// record ("Lowest in 3 months") is the title
export const PriceCheckCard = ({ check }: IProps) => {
  const { locale } = useLocale();
  const t = useTranslations('PriceCheck');
  const recordLabel = usePriceRecordLabel();
  const { price, low, high, usual, verdict, days, record } = check;
  const isGood = record?.kind === PriceRecordEnum.Lowest || verdict === PriceVerdictEnum.Lowest || verdict === PriceVerdictEnum.Good;
  const share = high > low ? (price - low) / (high - low) : undefined;

  return (
    <View accessible className="gap-3 rounded-card border border-line bg-surface p-4">
      <View className="flex-row items-baseline justify-between gap-3">
        <Text className={`shrink text-base font-semibold ${isGood ? 'text-teal' : 'text-foreground'}`}>
          {record ? recordLabel(record) : t(verdict, { days })}
        </Text>
        <Text className="text-lg font-semibold text-foreground">{formatDenars(price, locale)}</Text>
      </View>
      {share === undefined ? null : (
        <View className="gap-1.5">
          <View className="h-3 justify-center">
            <View className="h-1.5 rounded-chip bg-line" />
            {/* the dot's own width is taken off, so it stays inside at both ends */}
            <View className="absolute inset-x-0 pr-3">
              <View
                className={`h-3 w-3 rounded-full ${isGood ? 'bg-teal' : 'bg-foreground'}`}
                style={{ marginLeft: `${share * 100}%` }}
              />
            </View>
          </View>
          <View className="flex-row justify-between">
            <Text className="text-xs text-slate">{t('rangeLow', { price: formatDenars(low, locale) })}</Text>
            <Text className="text-xs text-slate">{t('rangeHigh', { price: formatDenars(high, locale) })}</Text>
          </View>
        </View>
      )}
      <Text className="text-sm text-slate">
        {share === undefined ? t('same', { days }) : t('usualIs', { price: formatDenars(usual, locale), days })}
      </Text>
    </View>
  );
};
