import { router, useLocalSearchParams } from 'expo-router';

import { ShopScreen } from '@/components/layouts/shop-screen/shop-screen.component';

// Shopping: one trip in three steps; ?list=<id> is a list's "Shop now",
// ?step=where opens it on Where to shop
const ShopRoute = () => {
  const { list, step } = useLocalSearchParams<{ list?: string; step?: string }>();
  return (
    <ShopScreen
      listId={list}
      opensWhere={step === 'where'}
      onLinkApplied={() => router.setParams({ list: undefined, step: undefined })}
    />
  );
};

export default ShopRoute;
