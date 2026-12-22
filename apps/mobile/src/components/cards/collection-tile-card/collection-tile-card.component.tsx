import { Image } from 'expo-image';
import { router } from 'expo-router';
import { useState } from 'react';
import { Pressable, Text, View } from 'react-native';
import { useTranslations } from 'use-intl';

import { CollectionIcon } from '@/components/icons/collection-icon/collection-icon.component';
import { useLocale } from '@/context/locale/useLocale.hook';
import { formatDenars, formatLongDay } from '@/utils/helpers/format.helpers';
import { localName } from '@/utils/helpers/locale-name.helpers';

import {
  COLLECTION_TILE_PHOTO_HEIGHT,
  COLLECTION_TILE_PHOTOS,
  COLLECTION_TILE_WIDTH,
} from './collection-tile-card.constants';
import type { ICollectionTileCardProps } from './collection-tile-card.types';

// apps/web's collection-card: a seasonal collection's photos, name and one
// line, how many products, the lowest price today and until when
export const CollectionTileCard = ({ collection }: ICollectionTileCardProps) => {
  const { locale } = useLocale();
  const t = useTranslations('Collections');
  // photos that didn't load leave the row; with none left, the collection's drawing
  const [failed, setFailed] = useState<string[]>([]);
  const photos = collection.previewImages.filter((uri) => !failed.includes(uri)).slice(0, COLLECTION_TILE_PHOTOS);

  return (
    <Pressable
      accessibilityRole="link"
      onPress={() => router.push({ pathname: '/collections/[slug]', params: { slug: collection.slug } })}
      style={{ width: COLLECTION_TILE_WIDTH }}
      className="overflow-hidden rounded-card border border-line bg-surface active:opacity-70"
    >
      <View
        style={{ height: COLLECTION_TILE_PHOTO_HEIGHT }}
        className={`flex-row justify-center gap-2 border-b-4 border-teal p-3 ${photos.length ? 'bg-photo' : 'items-center bg-teal-soft'}`}
      >
        {photos.length ? (
          photos.map((uri) => (
            <Image
              key={uri}
              source={{ uri }}
              onError={() => setFailed((current) => [...current, uri])}
              style={{ flex: 1 }}
              contentFit="contain"
            />
          ))
        ) : (
          <CollectionIcon slug={collection.slug} token="teal" size={44} />
        )}
      </View>
      <View className="grow gap-1 p-3">
        <View className="flex-row items-center gap-1.5">
          {photos.length ? <CollectionIcon slug={collection.slug} token="teal" size={18} /> : null}
          <Text numberOfLines={1} className="shrink text-base font-semibold text-foreground">
            {localName(locale, collection.name)}
          </Text>
        </View>
        <Text numberOfLines={2} className="text-sm text-slate">
          {localName(locale, collection.tagline)}
        </Text>
        <View className="mt-auto flex-row items-baseline justify-between gap-2 pt-1">
          <Text className="text-xs text-slate">{t('products', { count: collection.total })}</Text>
          {collection.minPrice !== undefined ? (
            <Text className="text-sm font-semibold text-foreground">
              {t('fromPrice', { price: formatDenars(collection.minPrice, locale) })}
            </Text>
          ) : null}
        </View>
        {collection.endsOn ? (
          <Text className="text-xs font-medium text-teal">
            {t('until', { day: formatLongDay(collection.endsOn, locale) })}
          </Text>
        ) : null}
      </View>
    </Pressable>
  );
};
