import { router } from 'expo-router';
import { useMemo } from 'react';
import { ActivityIndicator, Pressable, Text, View } from 'react-native';
import { useTranslations } from 'use-intl';

import { ActionButton } from '@/components/buttons/action-button/action-button.component';
import { ChainLogo } from '@/components/indicators/chain-logo/chain-logo.component';
import { bestMarkets } from '@/components/lists/home-lists/home-lists.helpers';
import { useLocale } from '@/context/locale/useLocale.hook';
import type { IShoppingListItem } from '@/context/shopping-list/ShoppingList.context.types';
import { useShopPlan } from '@/hooks/use-shop-plan/use-shop-plan.hook';
import { formatDenars, formatQty } from '@/utils/helpers/format.helpers';

const NO_CHAINS: readonly string[] = [];

interface IProps {
  name: string;
  /** what's left to buy */
  items: IShoppingListItem[];
  /** the account's list; none for a guest's one list */
  listId?: string;
  width: number;
}
// One list on Home: what's left to buy and its best trip: one market, or two or
// three with what they save. Opens Shopping with the list.
export const HomeListCard = ({ name, items, listId, width }: IProps) => {
  const t = useTranslations('HomeLists');
  const plan = useTranslations('Plan');
  const { locale } = useLocale();
  const shop = useShopPlan(items, true, NO_CHAINS);
  const best = useMemo(() => bestMarkets(shop.result, shop.preference), [shop.result, shop.preference]);

  return (
    <View style={{ width }} className="flex-1 rounded-card border border-line bg-surface">
      <View className="flex-row items-baseline justify-between gap-3 px-4 pt-3">
        <Text numberOfLines={1} className="flex-1 text-base font-semibold text-foreground">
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
        <Pressable
          accessibilityRole="link"
          onPress={() => router.push(listId ? { pathname: '/shop', params: { list: listId } } : '/shop')}
          className="flex-1 px-4 pb-3 active:opacity-70"
        >
          <View className="gap-1 py-3">
            <View className="flex-row items-center gap-2">
              {best.plan.stores.map((s) => (
                <ChainLogo key={s.storeId} chain={s.chain} size={22} />
              ))}
              <View className="flex-1" />
              <Text className="text-lg font-semibold text-foreground">{formatDenars(best.plan.total, locale)}</Text>
            </View>
            <Text className="font-medium text-foreground">{best.plan.stores.map((s) => s.chain.name).join(' + ')}</Text>
            <View className="flex-row flex-wrap items-center gap-x-2 gap-y-1 pt-1">
              {best.saved ? (
                <View className="rounded-chip bg-teal-soft px-2 py-0.5">
                  <Text className="text-sm font-semibold text-teal">
                    {t('save', { amount: formatDenars(best.saved, locale) })}
                  </Text>
                </View>
              ) : best.adds ? (
                <View className="rounded-chip bg-teal-soft px-2 py-0.5">
                  <Text className="text-sm font-semibold text-teal">{t('adds', { count: best.adds })}</Text>
                </View>
              ) : null}
              <Text className="text-sm text-slate">
                {[
                  t('markets', { count: best.plan.stores.length }),
                  best.plan.missing.length
                    ? plan('found', { found: items.length - best.plan.missing.length, total: items.length })
                    : undefined,
                  best.extraKm && best.extraKm > 0
                    ? plan('altFarther', { km: formatQty(best.extraKm, locale) })
                    : undefined,
                ]
                  .filter(Boolean)
                  .join(' · ')}
              </Text>
            </View>
          </View>
          <View className="mt-auto border-t border-line pt-3">
            <Text className="text-sm font-medium text-teal">{t('shop')} →</Text>
          </View>
        </Pressable>
      ) : (
        <Text className="p-4 text-base text-slate">{plan('noStores')}</Text>
      )}
    </View>
  );
};
