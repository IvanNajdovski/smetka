import { Image } from 'expo-image';
import { Text, View } from 'react-native';

import type { IChainLogoProps } from './chain-logo.types';

// A chain's logo on its fixed plate (theming.md: logos never sit on the
// flipping surfaces, which hide dark ink in dark mode); the name when the
// chain has no logo
export const ChainLogo = ({ chain, size = 24 }: IChainLogoProps) => {
  const plate = chain.logoOnDark ? 'bg-logo-plate-dark' : 'bg-logo-plate';

  return (
    <View
      accessibilityLabel={chain.name}
      style={{ height: size, width: size * 2 }}
      className={`items-center justify-center overflow-hidden rounded-chip border border-line px-1 ${plate}`}
    >
      {chain.logoUrl ? (
        <Image source={{ uri: chain.logoUrl }} style={{ width: '100%', height: '100%' }} contentFit="contain" />
      ) : (
        <Text numberOfLines={1} className="text-[10px] font-semibold text-ink">
          {chain.name}
        </Text>
      )}
    </View>
  );
};
