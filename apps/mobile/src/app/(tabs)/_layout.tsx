import { Tabs } from 'expo-router/js-tabs';

import { AppTabBar } from '@/components/layouts/app-tab-bar/app-tab-bar.component';
import { RECEIPTS_ENABLED } from '@/utils/constants/features.constants';

// Home · Search · [Scan] · List · Receipts: the order here is the order on
// screen; the Scan button is drawn by AppTabBar, it has no route. No Receipts
// tab while RECEIPTS_ENABLED is off
const TabsLayout = () => {
  return (
    <Tabs tabBar={(props) => <AppTabBar {...props} />} screenOptions={{ headerShown: false }}>
      <Tabs.Screen name="index" />
      <Tabs.Screen name="search" />
      <Tabs.Screen name="list" />
      <Tabs.Protected guard={RECEIPTS_ENABLED}>
        <Tabs.Screen name="receipts" />
      </Tabs.Protected>
    </Tabs>
  );
};

export default TabsLayout;
