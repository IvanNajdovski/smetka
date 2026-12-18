import { ProductActions } from '@/components/buttons/product-actions/product-actions.component';
import { Image } from 'expo-image';
import { router } from 'expo-router';
import { Pressable, Text, View } from 'react-native';
import { useTranslations } from 'use-intl';

import { ListButton } from '@/components/buttons/list-button/list-button.component';
import { ChainLogo } from '@/components/indicators/chain-logo/chain-logo.component';
import { useLocale } from '@/context/locale/useLocale.hook';
import { formatDenars } from '@/utils/helpers/format.helpers';
import { localName } from '@/utils/helpers/locale-name.helpers';

import { DEAL_TILE_NAME_HEIGHT, DEAL_TILE_WIDTH } from './deal-tile-card.constants';
import type { IDealTileCardProps } from './deal-tile-card.types';

export const DealTileCard = ({ deal }: IDealTileCardProps) => {
  const { locale } = useLocale();
  const t = useTranslations('ProductRow');

  const name = localName(locale, { mk: deal.name, en: deal.nameEn });

  return (
    <View style={{ width: DEAL_TILE_WIDTH }} className="overflow-hidden rounded-[16px] border border-line bg-surface">
      <Pressable
        accessibilityRole="link"
        accessibilityLabel={name}
        onPress={() => router.push({ pathname: '/products/[id]', params: { id: deal.goldProductId } })}
        disabled={deal.unlisted}
        className="active:opacity-70"
      >
        <View style={{ height: DEAL_TILE_WIDTH - 22 }} className="bg-photo p-3">
          {deal.imageUrl ? (
            <Image source={{ uri: deal.imageUrl }} style={{ flex: 1 }} contentFit="contain" />
          ) : (
            <View className="flex-1 items-center justify-center">
              <ChainLogo chain={deal.chain} size={42} />
            </View>
          )}
          {deal.discountPct ? (
            <View className="absolute left-1.5 top-1.5 rounded-full bg-amber px-1.5 py-0.5">
              <Text className="text-xs font-semibold text-ink">{t('off', { pct: deal.discountPct })}</Text>
            </View>
          ) : null}
        </View>
        <View className="px-3 pt-2 gap-1">
          <ChainLogo chain={deal.chain} size={18} />
          <Text
            numberOfLines={2}
            style={{ height: DEAL_TILE_NAME_HEIGHT }}
            className="text-sm font-medium text-foreground"
          >
            {name}
          </Text>
        </View>
      </Pressable>
      <View className="absolute top-1 right-1">
        <ProductActions details={deal} goldProductId={deal.goldProductId} name={name} />
      </View>
      <View className="mx-2.5 mt-2 flex-row items-center justify-between gap-2 border-t border-line pb-2.5 pt-2">
        <View className="flex-1">
          <Text className="text-lg font-bold text-foreground">{formatDenars(deal.price, locale)}</Text>
          {deal.regularPrice !== undefined && deal.regularPrice > deal.price ? (
            <Text className="text-xs text-slate line-through">{formatDenars(deal.regularPrice, locale)}</Text>
          ) : null}
        </View>
        <ListButton
          product={{ id: deal.goldProductId, name: deal.name, nameEn: deal.nameEn, imageUrl: deal.imageUrl }}
        />
      </View>
    </View>
  );
};
