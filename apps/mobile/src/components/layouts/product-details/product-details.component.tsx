import { ProductActions } from '@/components/buttons/product-actions/product-actions.component';
import { OfflineNotice } from '@/components/indicators/offline-notice/offline-notice.component';
import { PriceCheckCard } from '@/components/cards/price-check-card/price-check-card.component';
import { isCheckOf, offerStores } from '@smetka/api-client';
import { useQueryClient } from '@tanstack/react-query';
import { router } from 'expo-router';
import { useEffect, useState } from 'react';
import { ScrollView, Text, View } from 'react-native';
import { useTranslations } from 'use-intl';

import {
  useCheaperQuery,
  useProductPageQuery,
  useProductPriceCheckQuery,
  useProductRedirectQuery,
  useProductStoresQuery,
  useSimilarQuery,
} from '@/api/queries/landing/landing.queries';
import { ActionButton } from '@/components/buttons/action-button/action-button.component';
import { ChainOfferCard } from '@/components/cards/chain-offer-card/chain-offer-card.component';
import { ProductTileRow } from '@/components/carousels/product-tile-row/product-tile-row.component';
import { PriceHistoryChart } from '@/components/charts/price-history-chart/price-history-chart.component';
import { ImageGallery } from '@/components/carousels/image-gallery/image-gallery.component';
import { DietBadges } from '@/components/indicators/diet-badges/diet-badges.component';
import { ScreenLoader } from '@/components/indicators/screen-loader/screen-loader.component';
import { FormBanner } from '@/components/inputs/form-banner/form-banner.component';
import { useLocale } from '@/context/locale/useLocale.hook';
import { PRODUCT_LABEL_ENABLED } from '@/utils/constants/features.constants';
import { ErrorHelpers } from '@/utils/helpers/error.helpers';
import { formatDenars, formatSize } from '@/utils/helpers/format.helpers';
import { localName } from '@/utils/helpers/locale-name.helpers';
import { isAsideOffer, offerKey } from '@/utils/helpers/offer.helpers';
import { pageFromListed } from '@/utils/helpers/product-page.helpers';

import type { IProductDetailsProps } from './product-details.types';

// The site's product page on a phone: photos, every chain's price (stores
// on demand), Add to list, and (when PRODUCT_LABEL_ENABLED) diet facts,
// ingredients and allergens. A merged product opens the one it went to.
// The product screen, and the scanner once a barcode finds its product
export const ProductDetails = ({ goldProductId: id, listed, onMerged, photoHeight }: IProductDetailsProps) => {
  const { locale } = useLocale();
  const t = useTranslations();
  const cheaperItems = useCheaperQuery(id).data?.items ?? [];
  // the same product's other sizes first, then others of its kind
  const similarItems = useSimilarQuery(id).data?.items ?? [];
  const priceCheck = useProductPriceCheckQuery(id).data?.check;
  const productQuery = useProductPageQuery(id);

  const [openChainId, setOpenChainId] = useState<string>();

  const storesQuery = useProductStoresQuery(id, Boolean(openChainId));

  const isMissing = !productQuery.data && ErrorHelpers.isMissing(productQuery.error);
  const redirectQuery = useProductRedirectQuery(id, isMissing);
  const mergedInto = isMissing ? redirectQuery.data?.goldProductId : undefined;
  // a product that's gone isn't kept from the list; any other failure is
  const product = productQuery.data ?? (listed && !isMissing ? pageFromListed(listed) : undefined);
  const cache = useQueryClient();
  useEffect(() => {
    if (product)
      cache.setQueryData<string[]>(['recent-products'], (ids = []) =>
        [id, ...ids.filter((value) => value !== id)].slice(0, 8),
      );
  }, [cache, id, product]);
  useEffect(() => {
    if (!mergedInto) return;
    if (onMerged) onMerged(mergedInto);
    else router.replace({ pathname: '/products/[id]', params: { id: mergedInto } });
  }, [mergedInto]); // eslint-disable-line react-hooks/exhaustive-deps

  if ((productQuery.isLoading && !product) || (isMissing && !redirectQuery.isError)) return <ScreenLoader />;

  if (!product) {
    const isGone = isMissing && ErrorHelpers.isMissing(redirectQuery.error);
    return (
      <View className="flex-1 gap-3 bg-background px-5 py-6">
        <FormBanner tone="error">{t(isGone ? 'ProductPage.unavailable' : 'Product.loadError')}</FormBanner>
        {isGone ? null : (
          <ActionButton
            variant="secondary"
            label={t('Product.retry')}
            onPress={() => void (isMissing ? redirectQuery : productQuery).refetch()}
          />
        )}
      </View>
    );
  }

  const name = localName(locale, { mk: product.name, en: product.nameEn });
  const size = formatSize(product.size, locale) ?? product.sizeLabel;
  const brand = product.brand ? localName(locale, { mk: product.brand.name, en: product.brand.nameEn }) : undefined;
  const brandId = product.brand?.id ?? '';
  const category = product.category
    ? localName(locale, { mk: product.category.name, en: product.category.nameEn, sq: product.category.nameSq })
    : undefined;
  const firstConfirmed = product.offers.find((offer) => !isAsideOffer(offer));
  const dietary = product.dietary;
  const allergens = dietary?.allergens ?? [];

  return (
    <View className="flex-1 bg-background">
      <OfflineNotice pricesAt={productQuery.dataUpdatedAt} />
      <ScrollView contentContainerClassName="gap-6 px-5 py-4">
        {productQuery.isError && !productQuery.data ? (
          <View className="gap-3">
            <FormBanner tone="error">{t('ProductPage.partial')}</FormBanner>
            <ActionButton
              variant="secondary"
              label={t('Product.retry')}
              loading={productQuery.isFetching}
              onPress={() => void productQuery.refetch()}
            />
          </View>
        ) : null}
        <View>
          <ProductActions
            details={{ name: product.name, nameEn: product.nameEn, imageUrl: product.imageUrls[0] }}
            goldProductId={product.goldProductId}
            name={name}
          >
            <ImageGallery
              imageUrls={product.imageUrls}
              name={name}
              productId={product.goldProductId}
              height={photoHeight}
            />
          </ProductActions>
        </View>

        <View className="gap-2">
          {brandId ? (
            <Text
              accessibilityRole="link"
              onPress={() => router.push({ pathname: '/brands/[id]', params: { id: brandId } })}
              className="self-start py-1 text-sm font-medium uppercase tracking-wide text-teal"
            >
              {brand}
            </Text>
          ) : null}
          <View className="flex-row items-center gap-3">
            <Text accessibilityRole="header" className="flex-1 text-2xl font-semibold text-foreground">
              {name}
            </Text>
          </View>
          {size || category ? (
            <Text className="text-sm text-slate">{[size, category].filter(Boolean).join(' · ')}</Text>
          ) : null}
          {/* the answer first: the cheapest confirmed price, and where */}
          {firstConfirmed ? (
            <View className="gap-0.5">
              <Text className="text-3xl font-semibold text-foreground">{formatDenars(firstConfirmed.price, locale)}</Text>
              <Text className="text-sm text-slate">
                {[
                  product.offers.length > 1
                    ? t('ProductPage.cheapestAt', { chain: firstConfirmed.chain.name })
                    : firstConfirmed.chain.name,
                  product.marketPrice !== undefined && product.offers.length > 1
                    ? t('ProductPage.average', { price: formatDenars(product.marketPrice, locale) })
                    : undefined,
                ]
                  .filter(Boolean)
                  .join(' · ')}
              </Text>
            </View>
          ) : null}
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
              const key = offerKey(offer);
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
                  stores={offerStores(storesQuery.data, offer)}
                  onToggleStores={() => setOpenChainId(isOpen ? undefined : key)}
                />
              );
            })
          )}
        </View>

        {isCheckOf(priceCheck, firstConfirmed?.price) ? <PriceCheckCard check={priceCheck} /> : null}
        <PriceHistoryChart key={id} goldProductId={id} />

        {PRODUCT_LABEL_ENABLED && dietary ? (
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

        {PRODUCT_LABEL_ENABLED ? (
          <View className="gap-1">
            <Text accessibilityRole="header" className="text-lg font-semibold text-foreground">
              {t('ProductPage.ingredients')}
            </Text>
            <Text className="text-sm text-foreground">{product.ingredients?.text ?? t('ProductPage.noLabel')}</Text>
            {product.dataCredit ? (
              <Text className="text-xs text-slate">{t('ProductPage.source', { credit: product.dataCredit })}</Text>
            ) : null}
          </View>
        ) : null}

        <ProductTileRow title={t('Today.alternatives')} products={cheaperItems} />
        <ProductTileRow title={t('ProductPage.similarTitle')} products={similarItems} />
      </ScrollView>
    </View>
  );
};
