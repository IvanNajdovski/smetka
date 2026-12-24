import { router } from 'expo-router';
import type { BottomTabBarProps } from 'expo-router/js-tabs';
import { Pressable, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useTranslations } from 'use-intl';

import { AppIcon } from '@/components/icons/app-icon/app-icon.component';
import { AppIconEnum } from '@/components/icons/app-icon/app-icon.types';
import { RECEIPTS_ENABLED } from '@/utils/constants/features.constants';

import { APP_TABS, SCAN_BUTTON_POSITION } from './app-tab-bar.constants';

// Custom tab bar instead of the default one: the default takes raw color
// values (tabBarActiveTintColor etc.), this one uses the theme tokens. Scan
// is a button in the middle, not a tab: it opens the public product
// scanner (/scan), which also offers a receipt while RECEIPTS_ENABLED.
export const AppTabBar = ({ state, navigation }: BottomTabBarProps) => {
  const insets = useSafeAreaInsets();
  const t = useTranslations('Tabs');

  const handleScan = () => router.push('/scan');

  const renderTab = (route: (typeof state.routes)[number], index: number) => {
    const tab = APP_TABS[route.name];
    if (!tab) return null;
    const isFocused = state.index === index;
    const onPress = () => {
      const event = navigation.emit({ type: 'tabPress', target: route.key, canPreventDefault: true });
      if (!isFocused && !event.defaultPrevented) {
        navigation.navigate(route.name, route.params);
      }
    };
    return (
      <Pressable
        key={route.key}
        accessibilityRole="tab"
        accessibilityState={{ selected: isFocused }}
        accessibilityLabel={t(tab.labelKey)}
        onPress={onPress}
        className="flex-1 items-center gap-1 pb-2 pt-2.5"
      >
        <AppIcon name={tab.icon} token={isFocused ? 'teal' : 'slate'} />
        <Text className={`text-xs font-medium ${isFocused ? 'text-teal' : 'text-slate'}`}>{t(tab.labelKey)}</Text>
      </Pressable>
    );
  };

  return (
    <View
      style={{ paddingBottom: insets.bottom }}
      className="flex-row items-end border-t border-line bg-background px-2"
    >
      {state.routes.slice(0, SCAN_BUTTON_POSITION).map((route, index) => renderTab(route, index))}
      {RECEIPTS_ENABLED ? (
        <View className="flex-1 items-center pb-2 pt-1.5">
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={t('scanLabel')}
            onPress={handleScan}
            className="h-12 w-14 items-center justify-center rounded-control bg-ink active:bg-ink-hover"
          >
            <AppIcon name={AppIconEnum.Camera} token="paper" size={26} />
          </Pressable>
        </View>
      ) : (
        // four buttons have no middle for a raised one: it looks like the tabs
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={t('scan')}
          accessibilityHint={t('scanHint')}
          onPress={handleScan}
          className="flex-1 items-center gap-1 pb-2 pt-2.5"
        >
          <AppIcon name={AppIconEnum.Camera} token="slate" />
          <Text className="text-xs font-medium text-slate">{t('scan')}</Text>
        </Pressable>
      )}
      {state.routes.slice(SCAN_BUTTON_POSITION).map((route, index) => renderTab(route, index + SCAN_BUTTON_POSITION))}
    </View>
  );
};
