import { Image } from 'expo-image';
import { useState } from 'react';
import { View } from 'react-native';
import { useTranslations } from 'use-intl';

import { AppIcon } from '@/components/icons/app-icon/app-icon.component';
import { AppIconEnum } from '@/components/icons/app-icon/app-icon.types';

import type { IProductImageProps } from './product-image.types';

// A product's photo, filling its plate; without one, or when it fails to
// load, a gray plate with a photo icon that also covers the plate's padding
export const ProductImage = ({ imageUrl, label, iconSize = 24 }: IProductImageProps) => {
  const t = useTranslations('Photo');

  // the address, not a flag: a reused row gets a new photo
  const [failedUrl, setFailedUrl] = useState<string>();

  if (!imageUrl || imageUrl === failedUrl) {
    return (
      <View
        accessible
        accessibilityLabel={t('placeholder')}
        className="absolute inset-0 items-center justify-center bg-photo-empty"
      >
        <AppIcon name={AppIconEnum.Photo} token="slate" size={iconSize} />
      </View>
    );
  }

  return (
    <Image
      source={{ uri: imageUrl }}
      onError={() => setFailedUrl(imageUrl)}
      style={{ flex: 1 }}
      contentFit="contain"
      accessibilityLabel={label}
    />
  );
};
