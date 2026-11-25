import type { BottomTabBarProps } from 'expo-router/js-tabs';
import { router } from 'expo-router';
import { Pressable, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { APP_TAB_LABELS } from './app-tab-bar.constants';

// Custom tab bar instead of the default one: the default takes raw color
// values (tabBarActiveTintColor etc.), this one uses the theme tokens via
// className. The Scan button sits between the tabs and opens the capture
// flow as a full-screen modal rather than being a tab itself.
export const AppTabBar = ({ state, navigation }: BottomTabBarProps) => {
  const insets = useSafeAreaInsets();

  const [firstRoute, ...otherRoutes] = state.routes;

  const renderTab = (route: (typeof state.routes)[number]) => {
    const index = state.routes.indexOf(route);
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
        onPress={onPress}
        className="flex-1 items-center py-3"
      >
        <Text className={`text-sm font-medium ${isFocused ? 'text-teal' : 'text-slate'}`}>
          {APP_TAB_LABELS[route.name] ?? route.name}
        </Text>
      </Pressable>
    );
  };

  return (
    <View style={{ paddingBottom: insets.bottom }} className="flex-row items-center border-t border-ink-2 bg-background px-4">
      {firstRoute ? renderTab(firstRoute) : null}
      <Pressable
        accessibilityRole="button"
        accessibilityLabel="Scan a receipt"
        onPress={() => router.push('/capture')}
        className="mx-2 rounded-chip bg-ink px-6 py-2.5 active:bg-ink-hover"
      >
        <Text className="text-sm font-medium text-paper">Scan</Text>
      </Pressable>
      {otherRoutes.map(renderTab)}
    </View>
  );
};
