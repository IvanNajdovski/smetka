import { router } from 'expo-router';
import { Pressable, Text, View } from 'react-native';
import { useTranslations } from 'use-intl';

import { AppIcon } from '@/components/icons/app-icon/app-icon.component';
import { AppIconEnum } from '@/components/icons/app-icon/app-icon.types';
import { useShoppingList } from '@/context/shopping-list/useShoppingList.hook';

// Home's way to Shopping, the site header's cart (apps/web's
// list-link-button): how many products are left to buy (signed out, the
// phone's list; signed in, the trip under way), teal while there are any
export const ShopButton = () => {
  const t = useTranslations('Shop');
  const { items, isHydrated, isSaved, trip } = useShoppingList();
  const lines = isSaved ? (trip?.items ?? []) : items;
  const left = isHydrated ? lines.filter((i) => !i.checked).length : 0;

  return (
    <Pressable
      accessibilityRole="link"
      accessibilityLabel={left > 0 ? t('headerLinkCount', { count: left }) : t('headerLink')}
      hitSlop={6}
      onPress={() => router.push('/shop')}
      className={`h-10 w-10 items-center justify-center rounded-xl border active:opacity-60 ${left > 0 ? 'border-teal bg-teal-soft' : 'border-line bg-surface'}`}
    >
      <AppIcon name={AppIconEnum.Cart} token={left > 0 ? 'teal' : 'foreground'} size={22} />
      {left > 0 ? (
        <View className="absolute -right-1.5 -top-1.5 h-5 min-w-5 items-center justify-center rounded-full bg-teal px-1">
          <Text className="text-[11px] font-semibold text-surface">{left}</Text>
        </View>
      ) : null}
    </Pressable>
  );
};
