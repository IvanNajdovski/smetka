import { router, useLocalSearchParams } from 'expo-router';

import { ShopScreen } from '@/components/layouts/shop-screen/shop-screen.component';

// Shopping: one trip in three steps; ?list=<id> is a list's "Shop now"
const ShopRoute = () => {
  const { list } = useLocalSearchParams<{ list?: string }>();
  return <ShopScreen listId={list} onListApplied={() => router.setParams({ list: undefined })} />;
};

export default ShopRoute;
