import { useState } from 'react';
import { FlatList, Pressable, useWindowDimensions, View } from 'react-native';
import { useTranslations } from 'use-intl';

import { ProductImage } from '@/components/indicators/product-image/product-image.component';
import { ImagePreviewModal } from '@/components/modals/image-preview-modal/image-preview-modal.component';

import type { IImageGalleryProps } from './image-gallery.types';

const GALLERY_HEIGHT = 280;
const PLACEHOLDER_ICON_SIZE = 72;

// The product page's photos: swipe between them, dots under, a tap opens
// one full size. Photos sit on the light `photo` plate (theming.md).
export const ImageGallery = ({ imageUrls, name, productId }: IImageGalleryProps) => {
  const { width } = useWindowDimensions();
  const t = useTranslations('Photo');

  const [index, setIndex] = useState(0);
  const [openUrl, setOpenUrl] = useState<string>();

  const slideWidth = width - 40;

  if (imageUrls.length === 0) {
    return (
      <View style={{ height: GALLERY_HEIGHT }} className="overflow-hidden rounded-card">
        <ProductImage iconSize={PLACEHOLDER_ICON_SIZE} />
      </View>
    );
  }

  return (
    <View className="gap-2">
      <FlatList
        data={imageUrls}
        keyExtractor={(url) => url}
        horizontal
        pagingEnabled
        showsHorizontalScrollIndicator={false}
        onMomentumScrollEnd={(e) => setIndex(Math.round(e.nativeEvent.contentOffset.x / slideWidth))}
        renderItem={({ item }) => (
          <Pressable
            accessibilityRole="imagebutton"
            accessibilityLabel={t('open')}
            onPress={() => setOpenUrl(item)}
            style={{ width: slideWidth, height: GALLERY_HEIGHT }}
            className="overflow-hidden rounded-card bg-photo p-4"
          >
            <ProductImage imageUrl={item} label={name} iconSize={PLACEHOLDER_ICON_SIZE} />
          </Pressable>
        )}
      />
      {imageUrls.length > 1 ? (
        <View className="flex-row justify-center gap-1.5">
          {imageUrls.map((url, i) => (
            <View key={url} className={`h-1.5 w-1.5 rounded-full ${i === index ? 'bg-foreground' : 'bg-line'}`} />
          ))}
        </View>
      ) : null}
      {openUrl ? (
        <ImagePreviewModal isOpen onClose={() => setOpenUrl(undefined)} imageUrl={openUrl} title={name} />
      ) : null}
    </View>
  );
};
