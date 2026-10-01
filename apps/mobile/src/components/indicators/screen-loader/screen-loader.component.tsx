import { ActivityIndicator, Text, View } from 'react-native';

import type { IScreenLoaderProps } from './screen-loader.types';

export const ScreenLoader = ({ label }: IScreenLoaderProps) => {
  return (
    <View className="flex-1 items-center justify-center gap-3 bg-background px-8">
      {/* NativeWind maps text color onto ActivityIndicator's color prop */}
      <ActivityIndicator size="large" className="text-teal" />
      {label ? <Text className="text-center text-base text-slate">{label}</Text> : null}
    </View>
  );
};
