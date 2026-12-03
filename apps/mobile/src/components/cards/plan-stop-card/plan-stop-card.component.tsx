import { Text, View } from 'react-native';
import { useTranslations } from 'use-intl';

import { ChainLogo } from '@/components/indicators/chain-logo/chain-logo.component';
import { useLocale } from '@/context/locale/useLocale.hook';
import { formatDenars } from '@/utils/helpers/format.helpers';
import { localName } from '@/utils/helpers/locale-name.helpers';

import type { IPlanStopCardProps } from './plan-stop-card.types';

// One store of a "where to buy" plan: chain, address, distance, what to buy there
export const PlanStopCard = ({ store, stop }: IPlanStopCardProps) => {
  const { locale } = useLocale();
  const t = useTranslations('Plan');

  return (
    <View className="gap-2 rounded-card border border-line p-4">
      <View className="flex-row items-center gap-3">
        <ChainLogo chain={store.chain} size={28} />
        <View className="flex-1">
          <Text className="text-base font-medium text-foreground">
            {stop ? `${stop}. ` : ''}
            {store.name}
          </Text>
          <Text className="text-xs text-slate">
            {[store.address, store.town, store.distanceKm !== undefined ? t('away', { km: store.distanceKm.toFixed(1) }) : undefined]
              .filter(Boolean)
              .join(' · ')}
          </Text>
        </View>
        <Text className="text-base font-semibold text-foreground">{formatDenars(store.subtotal, locale)}</Text>
      </View>
      {store.items.map((item) => (
        <View key={item.goldProductId} className="flex-row justify-between gap-3">
          <Text numberOfLines={1} className="flex-1 text-sm text-foreground">
            {(item.quantity ?? 1) > 1 ? `${item.quantity} × ` : ''}
            {localName(locale, { mk: item.name, en: item.nameEn })}
          </Text>
          {item.price !== undefined ? (
            <Text
              className={`text-sm ${item.regularPrice !== undefined && item.regularPrice > item.price ? 'text-teal' : 'text-foreground'}`}
            >
              {formatDenars(item.price * (item.quantity ?? 1), locale)}
            </Text>
          ) : null}
        </View>
      ))}
    </View>
  );
};
