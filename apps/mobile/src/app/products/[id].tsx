import { ProductActions } from '@/components/buttons/product-actions/product-actions.component';
import { DealTileCard } from '@/components/cards/deal-tile-card/deal-tile-card.component';
import { useQueryClient } from '@tanstack/react-query';
import { useLocalSearchParams } from 'expo-router';
import { useEffect, useState } from 'react';
import { ScrollView, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useTranslations } from 'use-intl';

import { useCheaperQuery, useProductPageQuery, useProductStoresQuery } from '@/api/queries/landing/landing.queries';

import { ListButton } from '@/components/buttons/list-button/list-button.component';
import { ChainOfferCard } from '@/components/cards/chain-offer-card/chain-offer-card.component';
import { ImageGallery } from '@/components/carousels/image-gallery/image-gallery.component';
import { DietBadges } from '@/components/indicators/diet-badges/diet-badges.component';
import { ScreenLoader } from '@/components/indicators/screen-loader/screen-loader.component';
import { FormBanner } from '@/components/inputs/form-banner/form-banner.component';
import { useLocale } from '@/context/locale/useLocale.hook';
import { formatDenars, formatSize } from '@/utils/helpers/format.helpers';
import { localName } from '@/utils/helpers/locale-name.helpers';

// The site's product page on a phone: photos, every chain's price (stores
// on demand), diet facts, ingredients and allergens, Add to list
const ProductScreen = () => {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { locale } = useLocale();
  const t = useTranslations();
  const cheaper = useCheaperQuery(id);
  const productQuery = useProductPageQuery(id);

  const [openChainId, setOpenChainId] = useState<string>();

  const storesQuery = useProductStoresQuery(id, Boolean(openChainId));

  const product = productQuery.data;
  const cache = useQueryClient();
  useEffect(() => {
    if (product)
      cache.setQueryData<string[]>(['recent-products'], (ids = []) =>
        [id, ...ids.filter((value) => value !== id)].slice(0, 8),
      );
  }, [cache, id, product]);

  if (productQuery.isLoading) return <ScreenLoader />;

  if (!product) {
    return (
      <View className="flex-1 bg-background px-5 py-6">
        <FormBanner tone="error">{t('Product.loadError')}</FormBanner>
      </View>
    );
  }

  const name = localName(locale, { mk: product.name, en: product.nameEn });
  const size = formatSize(product.size, locale) ?? product.sizeLabel;
  const brand = product.brand ? localName(locale, { mk: product.brand.name, en: product.brand.nameEn }) : undefined;
  const category = product.category
    ? localName(locale, { mk: product.category.name, en: product.category.nameEn, sq: product.category.nameSq })
    : undefined;
  const firstConfirmed = product.offers.find((offer) => !offer.unconfirmed && !offer.secondClass);
  const dietary = product.dietary;
  const allergens = dietary?.allergens ?? [];

  return (
    <SafeAreaView edges={['bottom']} className="flex-1 bg-background">
      <ScrollView contentContainerClassName="gap-6 px-5 py-4">
        <ImageGallery imageUrls={product.imageUrls} name={name} productId={product.goldProductId} />

        <View className="gap-2">
          {brand ? <Text className="text-sm font-medium uppercase tracking-wide text-teal">{brand}</Text> : null}
          <Text accessibilityRole="header" className="text-2xl font-semibold text-foreground">
            {name}
          </Text>
          <Text className="text-sm text-slate">{[size, category].filter(Boolean).join(' · ')}</Text>
          {product.marketPrice !== undefined ? (
            <Text className="text-sm text-slate">
              {t('ProductPage.average', { price: formatDenars(product.marketPrice, locale) })}
            </Text>
          ) : null}
        </View>

        <View className="gap-3">
          <ListButton
            variant="full"
            product={{
              id: product.goldProductId,
              name: product.name,
              nameEn: product.nameEn,
              imageUrl: product.imageUrls[0],
            }}
          />
          <ProductActions goldProductId={product.goldProductId} name={name} inline />
        </View>

        <View className="gap-1">
          <Text accessibilityRole="header" className="text-lg font-semibold text-foreground">
            {t('ProductPage.pricesTitle')}
          </Text>
          <Text className="text-sm text-slate">{t('ProductPage.pricesSubtitle')}</Text>
          {product.offers.length === 0 ? (
            <Text className="py-3 text-base text-slate">{t('ProductPage.notPriced')}</Text>
          ) : (
            product.offers.map((offer) => {
              const key = `${offer.chain.id}${offer.secondClass ? ':2' : ''}`;
              const isOpen = openChainId === key;
              return (
                <ChainOfferCard
                  size={product.size}
                  key={key}
                  offer={offer}
                  isCheapest={offer === firstConfirmed && product.offers.length > 1}
                  isStoresOpen={isOpen}
                  isStoresLoading={isOpen && storesQuery.isLoading}
                  hasStoresError={isOpen && storesQuery.isError}
                  stores={storesQuery.data?.chains.find((c) => c.chain.id === offer.chain.id)}
                  onToggleStores={() => setOpenChainId(isOpen ? undefined : key)}
                />
              );
            })
          )}
        </View>

        {dietary ? (
          <View className="gap-2">
            <Text accessibilityRole="header" className="text-lg font-semibold text-foreground">
              {t('Product.diet')}
            </Text>
            <DietBadges dietary={dietary} />
            {allergens.length > 0 ? (
              <View className="gap-1">
                <Text className="text-sm font-medium text-foreground">{t('ProductPage.allergens')}</Text>
                <Text className="text-sm text-foreground">
                  {allergens.map((key) => t(`Allergens.${key}` as never)).join(', ')}
                </Text>
                {!dietary.allergensComplete ? (
                  <Text className="text-xs text-slate">{t('ProductPage.allergensIncomplete')}</Text>
                ) : null}
              </View>
            ) : null}
          </View>
        ) : null}

        <View className="gap-1">
          <Text accessibilityRole="header" className="text-lg font-semibold text-foreground">
            {t('ProductPage.ingredients')}
          </Text>
          <Text className="text-sm text-foreground">{product.ingredients?.text ?? t('ProductPage.noLabel')}</Text>
          {product.dataCredit ? (
            <Text className="text-xs text-slate">{t('ProductPage.source', { credit: product.dataCredit })}</Text>
          ) : null}
        </View>
        {cheaper.data?.items.length ? (
          <View className="gap-3">
            <Text className="text-lg font-semibold text-foreground">{t('Today.alternatives')}</Text>
            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerClassName="gap-3">
              {cheaper.data.items.map((item) => (
                <DealTileCard key={item.goldProductId} deal={item} />
              ))}
            </ScrollView>
          </View>
        ) : null}
      </ScrollView>
    </SafeAreaView>
  );
};

export default ProductScreen;
