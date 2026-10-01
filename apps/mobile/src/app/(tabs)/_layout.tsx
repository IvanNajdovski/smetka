import { Tabs } from 'expo-router/js-tabs';

import { AppTabBar } from '@/components/layouts/app-tab-bar/app-tab-bar.component';

const TabsLayout = () => {
  return (
    <Tabs tabBar={(props) => <AppTabBar {...props} />} screenOptions={{ headerShown: false }}>
      <Tabs.Screen name="index" />
      <Tabs.Screen name="spending" />
    </Tabs>
  );
};

export default TabsLayout;
