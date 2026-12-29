import { ActivityIndicator, Pressable, Text, View } from 'react-native';
import { useTranslations } from 'use-intl';

import { ChainLogo } from '@/components/indicators/chain-logo/chain-logo.component';
import { DiscountCheck } from '@/components/indicators/discount-check/discount-check.component';
import { useLocale } from '@/context/locale/useLocale.hook';
import { unitCost } from '@/utils/helpers/shopping.helpers';
import { formatDenars, formatMonthNumber, formatSize } from '@/utils/helpers/format.helpers';
import { isAsideOffer } from '@/utils/helpers/offer.helpers';

import type { IChainOfferCardProps } from './chain-offer-card.types';

// One chain's price on the product page: promotion, how many of its stores
// list it, how far its stores' prices spread, and (opened) the stores
export const ChainOfferCard = ({
  offer,
  size,
  isCheapest,
  stores,
  isStoresOpen,
  isStoresLoading,
  hasStoresError,
  onToggleStores,
}: IChainOfferCardProps) => {
  const { locale } = useLocale();
  const t = useTranslations();

  const unit = unitCost(offer.price, size);
  const isPromo = offer.regularPrice !== undefined && offer.regularPrice > offer.price;
  // the old price the shop names; DiscountCheck says what it really was
  const oldPrice = offer.discountCheck?.claimedPrice ?? (isPromo ? offer.regularPrice : undefined);
  const isAside = isAsideOffer(offer);

  return (
    <View className={`gap-2 border-b border-line py-3 ${isAside ? 'opacity-70' : ''}`}>
      <View className="flex-row items-center gap-3">
        <ChainLogo chain={offer.chain} size={26} />
        <View className="flex-1 gap-0.5">
          <View className="flex-row flex-wrap items-center gap-x-2">
            <Text className="text-base text-foreground">{offer.chain.name}</Text>
            {isCheapest ? (
              <View className="rounded-chip border border-teal bg-teal-soft px-1.5">
                <Text className="text-xs font-medium text-teal">{t('ProductPage.cheapest')}</Text>
              </View>
            ) : null}
          </View>
          <DiscountCheck offer={offer} />
          {offer.availability ? (
            <Text className="text-xs text-slate">
              {t('Product.atStores', { stores: offer.availability.stores, of: offer.availability.of })}
            </Text>
          ) : null}
          {offer.priceRange ? (
            <Text className="text-xs text-slate">
              {t('Product.priceRange', {
                low: formatDenars(offer.priceRange.low, locale),
                high: formatDenars(offer.priceRange.high, locale),
              })}
            </Text>
          ) : null}
          {offer.unconfirmed ? (
            <Text className="text-xs text-amber">
              {t('ProductPage.unconfirmed', { stores: offer.unconfirmed.stores, total: offer.unconfirmed.stores30d })}
            </Text>
          ) : null}
          {offer.secondClass ? <Text className="text-xs text-slate">{t('ProductPage.secondClass')}</Text> : null}
          {offer.shortDated ? (
            <View className="flex-row flex-wrap items-center gap-x-1.5">
              <View className="rounded-chip border border-amber px-1">
                <Text className="text-xs font-medium text-amber">
                  {offer.shortDated.until
                    ? t('ProductPage.shortDatedUntil', { month: formatMonthNumber(offer.shortDated.until) })
                    : t('ProductPage.shortDated')}
                </Text>
              </View>
              <Text className="text-xs text-slate">{t('ProductPage.neverCheapest')}</Text>
            </View>
          ) : null}
          {offer.reduced ? (
            <View className="flex-row flex-wrap items-center gap-x-1.5">
              <View className="rounded-chip border border-amber px-1">
                <Text className="text-xs font-medium text-amber">{t('ProductPage.reduced')}</Text>
              </View>
              {offer.shortDated ? null : <Text className="text-xs text-slate">{t('ProductPage.neverCheapest')}</Text>}
            </View>
          ) : null}
        </View>
        {/* full-width lines in a column with room to spare: at its exact width
            Android can cut the last word off ("1.790 ден / 1" without "кг") */}
        <View className="min-w-24 gap-0.5">
          <Text className={`text-right text-base font-semibold ${isPromo ? 'text-teal' : 'text-foreground'}`}>
            {formatDenars(offer.price, locale)}
          </Text>
          {unit ? (
            <Text className="text-right text-xs text-slate">
              {formatDenars(unit.price, locale)} / {formatSize({ value: 1, unit: unit.unit, packageSize: 1 }, locale)}
            </Text>
          ) : null}
          {oldPrice !== undefined ? (
            <Text className="text-right text-xs text-slate line-through">{formatDenars(oldPrice, locale)}</Text>
          ) : null}
        </View>
      </View>
      {offer.availability && !offer.unconfirmed ? (
        <Pressable accessibilityRole="button" onPress={onToggleStores} hitSlop={6} className="self-start">
          <Text className="text-sm font-medium text-teal">
            {isStoresOpen ? t('Product.hideStores') : t('Product.stores')}
          </Text>
        </Pressable>
      ) : null}
      {isStoresOpen ? (
        <View className="gap-1.5 pl-1">
          {isStoresLoading ? <ActivityIndicator className="self-start text-teal" /> : null}
          {hasStoresError ? <Text className="text-sm text-danger">{t('Product.storesLoadError')}</Text> : null}
          {stores?.oneList ? <Text className="text-sm text-slate">{t('Product.oneList')}</Text> : null}
          {stores?.stores.map((store) => (
            <View key={store.id} className="flex-row items-start justify-between gap-3">
              <View className="flex-1">
                <Text className="text-sm text-foreground">{store.name}</Text>
                {store.address || store.city ? (
                  <Text className="text-xs text-slate">{[store.address, store.city].filter(Boolean).join(', ')}</Text>
                ) : null}
              </View>
              <Text className="text-sm text-foreground">{formatDenars(store.price, locale)}</Text>
            </View>
          ))}
        </View>
      ) : null}
    </View>
  );
};
