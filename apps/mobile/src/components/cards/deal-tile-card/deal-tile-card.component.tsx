import { Image } from 'expo-image';
import { router } from 'expo-router';
import { Pressable, Text, View } from 'react-native';
import { useTranslations } from 'use-intl';

import { ChainLogo } from '@/components/indicators/chain-logo/chain-logo.component';
import { useLocale } from '@/context/locale/useLocale.hook';
import { formatDenars } from '@/utils/helpers/format.helpers';
import { localName } from '@/utils/helpers/locale-name.helpers';

import type { IDealTileCardProps } from './deal-tile-card.types';

const TILE_WIDTH = 148;

// A promotion on Home's sideways row: a whole-tile link (ui-components.md:
// cards in a grid/carousel stay whole-card links)
export const DealTileCard = ({ deal }: IDealTileCardProps) => {
  const { locale } = useLocale();
  const t = useTranslations('ProductRow');

  const name = localName(locale, { mk: deal.name, en: deal.nameEn });

  return (
    <Pressable
      accessibilityRole="link"
      accessibilityLabel={name}
      onPress={() => router.push({ pathname: '/products/[id]', params: { id: deal.goldProductId } })}
      style={{ width: TILE_WIDTH }}
      className="gap-1.5 active:opacity-70"
    >
      <View style={{ height: TILE_WIDTH }} className="overflow-hidden rounded-card bg-photo p-2">
        {deal.imageUrl ? <Image source={{ uri: deal.imageUrl }} style={{ flex: 1 }} contentFit="contain" /> : null}
        {deal.discountPct ? (
          <View className="absolute left-1.5 top-1.5 rounded-chip border border-amber bg-amber-soft px-1.5">
            <Text className="text-xs font-medium text-amber">{t('off', { pct: deal.discountPct })}</Text>
          </View>
        ) : null}
      </View>
      <Text numberOfLines={2} className="text-sm text-foreground">
        {name}
      </Text>
      <View className="flex-row flex-wrap items-baseline gap-x-1.5">
        <Text className="text-base font-semibold text-teal">{formatDenars(deal.price, locale)}</Text>
        {deal.regularPrice !== undefined ? (
          <Text className="text-xs text-slate line-through">{formatDenars(deal.regularPrice, locale)}</Text>
        ) : null}
      </View>
      <ChainLogo chain={deal.chain} size={18} />
    </Pressable>
  );
};
