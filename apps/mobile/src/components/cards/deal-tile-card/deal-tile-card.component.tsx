import { ProductActions } from '@/components/buttons/product-actions/product-actions.component';
import { Image } from 'expo-image';
import { router } from 'expo-router';
import { Pressable, Text, View } from 'react-native';
import { useTranslations } from 'use-intl';

import { ChainLogo } from '@/components/indicators/chain-logo/chain-logo.component';
import { PriceVerdict } from '@/components/indicators/price-verdict/price-verdict.component';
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
    <View style={{ width: DEAL_TILE_WIDTH }}>
      <ProductActions details={deal} goldProductId={deal.goldProductId} name={name}>
        <View className="overflow-hidden rounded-card border border-line bg-surface">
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
                <View className="absolute left-2 top-2 rounded-chip bg-amber px-1.5 py-0.5">
                  <Text className="text-xs font-semibold text-ink">{t('off', { pct: deal.discountPct })}</Text>
                </View>
              ) : null}
            </View>
            <View className="px-3 pt-2.5">
              <Text
                numberOfLines={2}
                style={{ height: DEAL_TILE_NAME_HEIGHT }}
                className="text-sm font-medium text-foreground"
              >
                {name}
              </Text>
              {/* its line is kept, so the card doesn't grow when it arrives */}
              <View className="mt-1 h-4 flex-row">
                <PriceVerdict productId={deal.goldProductId} price={deal.price} />
              </View>
            </View>
          </Pressable>
          {/* the site's price row: whose price, then the price with the old one over it */}
          <View className="mx-3 mt-1.5 h-14 flex-row items-center justify-between gap-2 border-t border-line">
            <ChainLogo chain={deal.chain} size={20} />
            <View className="items-end">
              {deal.regularPrice !== undefined && deal.regularPrice > deal.price ? (
                <Text className="text-xs text-slate line-through">{formatDenars(deal.regularPrice, locale)}</Text>
              ) : null}
              <Text className="text-base font-semibold text-foreground">{formatDenars(deal.price, locale)}</Text>
            </View>
          </View>
        </View>
      </ProductActions>
    </View>
  );
};
