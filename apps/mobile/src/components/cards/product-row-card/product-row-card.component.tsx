import { ProductActions } from '@/components/buttons/product-actions/product-actions.component';
import { router } from 'expo-router';
import { Pressable, Text, View } from 'react-native';
import { useTranslations } from 'use-intl';

import { ProductPhotoButton } from '@/components/buttons/product-photo-button/product-photo-button.component';
import { ChainLogo } from '@/components/indicators/chain-logo/chain-logo.component';
import { DiscountCheck } from '@/components/indicators/discount-check/discount-check.component';
import { PriceVerdict } from '@/components/indicators/price-verdict/price-verdict.component';
import { useLocale } from '@/context/locale/useLocale.hook';
import { formatDenars } from '@/utils/helpers/format.helpers';
import { isAsideOffer } from '@/utils/helpers/offer.helpers';
import { localName } from '@/utils/helpers/locale-name.helpers';

import type { IProductRowCardProps } from './product-row-card.types';

// One product in a list (ui-components.md, "Product rows"): the photo opens
// full size, the name opens the product page, Add to list is its own
// button. The price is the cheapest chain's (its logo under it); a
// promotion's badge sits on the photo, as on apps/web's product card.
export const ProductRowCard = ({ product }: IProductRowCardProps) => {
  const { locale } = useLocale();
  const t = useTranslations('ProductRow');

  const name = localName(locale, { mk: product.name, en: product.nameEn });
  const offer = product.offers.find((o) => o.chain.id === product.chain.id && !isAsideOffer(o));
  const isPromo = product.regularPrice !== undefined && product.regularPrice > product.price;
  const oldPrice = offer?.discountCheck?.claimedPrice ?? (isPromo ? product.regularPrice : undefined);

  return (
    <View className="border-b border-line">
      <ProductActions marks="corner" details={product} goldProductId={product.goldProductId} name={name}>
        <View className="flex-row items-center gap-3 py-3.5 pr-12">
          <View>
            <ProductPhotoButton imageUrl={product.imageUrl} name={name} productId={product.goldProductId} size={72} />
            {isPromo && product.discountPct ? (
              <View pointerEvents="none" className="absolute left-1 top-1 rounded-chip bg-amber px-1">
                <Text className="text-xs font-semibold text-ink">{t('off', { pct: product.discountPct })}</Text>
              </View>
            ) : null}
          </View>
          <View className="flex-1 gap-1">
            <Pressable
              accessibilityRole="link"
              onPress={() => router.push({ pathname: '/products/[id]', params: { id: product.goldProductId } })}
              hitSlop={4}
            >
              <Text numberOfLines={2} className="text-[15px] font-medium leading-5 text-foreground">
                {name}
              </Text>
            </Pressable>
            <View className="flex-row flex-wrap items-baseline gap-x-2">
              <Text className="text-base font-semibold text-foreground">{formatDenars(product.price, locale)}</Text>
              {oldPrice !== undefined ? (
                <Text className="text-xs text-slate line-through">{formatDenars(oldPrice, locale)}</Text>
              ) : null}
            </View>
            <View className="flex-row items-center gap-2">
              <ChainLogo chain={product.chain} size={18} />
              {product.chainsSelling > 1 ? (
                <Text className="text-xs text-slate">{t('chains', { count: product.chainsSelling })}</Text>
              ) : null}
              <PriceVerdict productId={product.goldProductId} price={product.price} />
            </View>
            {offer ? <DiscountCheck offer={offer} /> : null}
          </View>
        </View>
      </ProductActions>
    </View>
  );
};
