import { Image } from 'expo-image';
import { Text, View } from 'react-native';

import type { IBrandLogoProps } from './brand-logo.types';

// A brand's logo on its fixed plate (theming.md), square; its initial when
// it has no logo
export const BrandLogo = ({ brand, size = 48 }: IBrandLogoProps) => {
  const plate = brand.logoOnDark ? 'bg-logo-plate-dark' : 'bg-logo-plate';

  return (
    <View
      accessibilityLabel={brand.name}
      style={{ width: size, height: size }}
      className={`items-center justify-center overflow-hidden rounded-card p-1 ${plate}`}
    >
      {brand.logoUrl ? (
        <Image source={{ uri: brand.logoUrl }} style={{ width: '100%', height: '100%' }} contentFit="contain" />
      ) : (
        <Text className="text-lg font-semibold text-ink">{brand.name.slice(0, 1)}</Text>
      )}
    </View>
  );
};
