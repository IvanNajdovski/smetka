import { router } from 'expo-router';
import { useMemo } from 'react';
import { ActivityIndicator, Pressable, Text, View } from 'react-native';
import { useTranslations } from 'use-intl';

import { ActionButton } from '@/components/buttons/action-button/action-button.component';
import { bestMarkets } from '@/components/lists/home-lists/home-lists.helpers';
import { useLocale } from '@/context/locale/useLocale.hook';
import type { IShoppingListItem } from '@/context/shopping-list/ShoppingList.context.types';
import { useShopPlan } from '@/hooks/use-shop-plan/use-shop-plan.hook';
import { formatDenars } from '@/utils/helpers/format.helpers';

const NO_CHAINS: readonly string[] = [];
/** a priced card's height, so one still loading is as tall */
const HOME_LIST_CARD_MIN_HEIGHT = 144;

interface IProps {
  name: string;
  /** what's left to buy */
  items: IShoppingListItem[];
  /** the account's list; none for a guest's one list */
  listId?: string;
  width: number;
}
// One list on Home, kept low: how many markets and which on the left, the price
// and what it saves on the right. Opens Shopping with the list; "More options"
// opens it on Where to shop.
export const HomeListCard = ({ name, items, listId, width }: IProps) => {
  const t = useTranslations('HomeLists');
  const plan = useTranslations('Plan');
  const { locale } = useLocale();
  const shop = useShopPlan(items, true, NO_CHAINS);
  const best = useMemo(() => bestMarkets(shop.result, shop.preference), [shop.result, shop.preference]);
  // Shopping with this list, on its products or straight on Where to shop
  const open = (step?: 'where') => router.push({ pathname: '/shop', params: { list: listId, step } });

  return (
    <View
      // no flex-1 here or on what's inside: in a sideways row the phone gives
      // it a flex basis of 0, which beats the width and hides the card (the
      // browser doesn't)
      style={{ width, minHeight: HOME_LIST_CARD_MIN_HEIGHT }}
      className="rounded-card border border-line bg-surface"
    >
      <View className="flex-row items-baseline justify-between gap-3 px-4 pt-3">
        <Text numberOfLines={1} className="flex-1 text-lg font-semibold text-foreground">
          {name}
        </Text>
        <Text className="text-sm text-slate">{t('toBuy', { count: items.length })}</Text>
      </View>
      {!shop.isLoaded || shop.isLoading ? (
        <ActivityIndicator className="py-8 text-teal" />
      ) : !shop.place ? (
        <View className="gap-3 p-4">
          <Text className="text-base text-foreground">{t('needPlace')}</Text>
          <ActionButton variant="secondary" label={t('pickPlace')} onPress={() => router.push('/town')} />
        </View>
      ) : shop.isError ? (
        <View className="gap-3 p-4">
          <Text className="text-base text-foreground">{plan('loadError')}</Text>
          <ActionButton variant="secondary" label={plan('tryAgain')} onPress={shop.retry} />
        </View>
      ) : best ? (
        <>
          <Pressable
            accessibilityRole="link"
            onPress={() => open()}
            className="flex-row gap-3 px-4 pb-3 pt-2 active:opacity-70"
          >
            <View className="flex-1">
              <Text className="text-sm text-slate">{t('markets', { count: best.plan.stores.length })}</Text>
              <Text numberOfLines={2} className="text-base font-medium text-foreground">
                {best.plan.stores.map((s) => s.chain.name).join(' / ')}
              </Text>
              {best.plan.missing.length ? (
                <Text className="text-xs text-slate">
                  {plan('found', { found: items.length - best.plan.missing.length, total: items.length })}
                </Text>
              ) : null}
            </View>
            <View className="items-end">
              <Text className="text-lg font-semibold text-foreground">{formatDenars(best.plan.total, locale)}</Text>
              {best.saved || best.adds ? (
                <Text className="text-sm font-semibold text-teal">
                  {best.saved
                    ? t('save', { amount: formatDenars(best.saved, locale) })
                    : t('adds', { count: best.adds ?? 0 })}
                </Text>
              ) : null}
            </View>
          </Pressable>
          <View className="mt-auto flex-row justify-between gap-3 border-t border-line px-4">
            <Pressable accessibilityRole="link" onPress={() => open()} className="py-3 active:opacity-60">
              <Text className="text-sm font-medium text-teal">{t('shop')} →</Text>
            </Pressable>
            <Pressable accessibilityRole="link" onPress={() => open('where')} className="py-3 active:opacity-60">
              <Text className="text-sm font-medium text-teal">{t('moreOptions')} →</Text>
            </Pressable>
          </View>
        </>
      ) : (
        <Text className="p-4 text-base text-slate">{plan('noStores')}</Text>
      )}
    </View>
  );
};
