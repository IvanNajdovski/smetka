import { Tabs } from 'expo-router/js-tabs';

import { AppTabBar } from '@/components/layouts/app-tab-bar/app-tab-bar.component';

// Home · Search · [Scan] · List · More (`me`): the order here is the order on screen;
// the Scan button is drawn by AppTabBar, it has no route
const TabsLayout = () => {
  return (
    <Tabs tabBar={(props) => <AppTabBar {...props} />} screenOptions={{ headerShown: false }}>
      <Tabs.Screen name="index" />
      <Tabs.Screen name="search" />
      <Tabs.Screen name="list" />
      <Tabs.Screen name="me" />
    </Tabs>
  );
};

export default TabsLayout;
