import { useState } from 'react';
import { Pressable, View } from 'react-native';
import { useTranslations } from 'use-intl';

import { ProductImage } from '@/components/indicators/product-image/product-image.component';
import { ImagePreviewModal } from '@/components/modals/image-preview-modal/image-preview-modal.component';

import type { IProductPhotoButtonProps } from './product-photo-button.types';

/** the placeholder icon's share of the plate */
const PLACEHOLDER_ICON = 0.45;

// A product row's photo (ui-components.md, "Product rows"): a tap opens it
// full size; without a photo it is a plain placeholder, not a button
export const ProductPhotoButton = ({ imageUrl, name, productId, size = 64 }: IProductPhotoButtonProps) => {
  const t = useTranslations('Photo');

  const [isOpen, setIsOpen] = useState(false);

  if (!imageUrl) {
    return (
      <View style={{ width: size, height: size }} className="overflow-hidden rounded-card">
        <ProductImage iconSize={size * PLACEHOLDER_ICON} />
      </View>
    );
  }

  return (
    <>
      <Pressable
        accessibilityRole="imagebutton"
        accessibilityLabel={t('open')}
        onPress={() => setIsOpen(true)}
        style={{ width: size, height: size }}
        className="overflow-hidden rounded-card bg-photo p-1 active:opacity-70"
      >
        <ProductImage imageUrl={imageUrl} iconSize={size * PLACEHOLDER_ICON} />
      </Pressable>
      <ImagePreviewModal
        isOpen={isOpen}
        onClose={() => setIsOpen(false)}
        imageUrl={imageUrl}
        title={name}
        productId={productId}
      />
    </>
  );
};
