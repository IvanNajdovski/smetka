import { Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { OfflineNotice } from '@/components/indicators/offline-notice/offline-notice.component';

import type { IScreenShellProps } from './screen-shell.types';

export const ScreenShell = ({ title, headerRight, edges = ['top', 'bottom'], hasOwnNotice, children }: IScreenShellProps) => {
  return (
    <SafeAreaView edges={edges} className="flex-1 bg-background">
      {hasOwnNotice ? null : <OfflineNotice />}
      {title ? (
        <View className="flex-row items-center justify-between gap-3 px-5 pb-2 pt-3">
          <Text
            accessibilityRole="header"
            numberOfLines={1}
            className="shrink text-2xl font-semibold tracking-tight text-foreground"
          >
            {title}
          </Text>
          {headerRight}
        </View>
      ) : null}
      <View className="flex-1">{children}</View>
    </SafeAreaView>
  );
};
