import { Image } from 'expo-image';
import { router } from 'expo-router';
import { Pressable, Text, View } from 'react-native';
import { useTranslations } from 'use-intl';

import { ChainLogo } from '@/components/indicators/chain-logo/chain-logo.component';
import { useLocale } from '@/context/locale/useLocale.hook';
import { formatDenars } from '@/utils/helpers/format.helpers';
import { localName } from '@/utils/helpers/locale-name.helpers';

import { DEAL_TILE_NAME_HEIGHT, DEAL_TILE_WIDTH } from './deal-tile-card.constants';
import type { IDealTileCardProps } from './deal-tile-card.types';

// A promotion on Home's sideways row, a whole-tile link (ui-components.md:
// cards in a grid/carousel stay whole-card links). apps/web's product card:
// a bordered card, the photo on its plate with the promotion badge on it,
// the name held to two lines so every tile's price lines up, then the
// chain and the price on a ruled footer.
export const DealTileCard = ({ deal }: IDealTileCardProps) => {
  const { locale } = useLocale();
  const t = useTranslations('ProductRow');

  const name = localName(locale, { mk: deal.name, en: deal.nameEn });

  return (
    <Pressable
      accessibilityRole="link"
      accessibilityLabel={name}
      onPress={() => router.push({ pathname: '/products/[id]', params: { id: deal.goldProductId } })}
      style={{ width: DEAL_TILE_WIDTH }}
      className="overflow-hidden rounded-card border border-line bg-surface active:opacity-70"
    >
      <View style={{ height: DEAL_TILE_WIDTH - 2 }} className="bg-photo p-3">
        {deal.imageUrl ? <Image source={{ uri: deal.imageUrl }} style={{ flex: 1 }} contentFit="contain" /> : null}
        {deal.discountPct ? (
          <View className="absolute left-1.5 top-1.5 rounded-chip bg-amber px-1.5 py-0.5">
            <Text className="text-xs font-semibold text-ink">{t('off', { pct: deal.discountPct })}</Text>
          </View>
        ) : null}
      </View>
      <View className="px-2.5 pt-2">
        <Text numberOfLines={2} style={{ height: DEAL_TILE_NAME_HEIGHT }} className="text-sm font-medium text-foreground">
          {name}
        </Text>
      </View>
      <View className="mx-2.5 mt-2 flex-row items-center justify-between gap-2 border-t border-line pb-2.5 pt-2">
        <ChainLogo chain={deal.chain} size={20} />
        <View className="items-end">
          <Text className="text-base font-semibold text-foreground">{formatDenars(deal.price, locale)}</Text>
          {deal.regularPrice !== undefined ? (
            <Text className="text-xs text-slate line-through">{formatDenars(deal.regularPrice, locale)}</Text>
          ) : null}
        </View>
      </View>
    </Pressable>
  );
};
