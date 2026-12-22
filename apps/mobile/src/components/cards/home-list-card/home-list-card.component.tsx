import type { IShopPlan } from '@smetka/shared-types';
import { Image } from 'expo-image';
import { router } from 'expo-router';
import { Pressable, Text, View } from 'react-native';
import { useTranslations } from 'use-intl';
import { BasketArt } from '@/components/home/basket-art';
import { ChainLogo } from '@/components/indicators/chain-logo/chain-logo.component';
import { useLocale } from '@/context/locale/useLocale.hook';
import { useShoppingList } from '@/context/shopping-list/useShoppingList.hook';
import { formatDenars } from '@/utils/helpers/format.helpers';

interface Props {
  best?: IShopPlan;
  mix?: { plan: IShopPlan; saved?: number };
}
export const HomeListCard = ({ best, mix }: Props) => {
  const { items, isSaved, lists, currentListId } = useShoppingList();
  const t = useTranslations();
  const { locale } = useLocale();
  const currentList = isSaved ? lists.find((l) => l.id === currentListId) : undefined;
  const name = currentList?.name || t('List.title');
  const pending = items.filter((i) => !i.checked);
  const photos = pending.filter((i) => i.imageUrl).slice(0, 3);
  const empty = items.length === 0;
  const complete = !empty && !pending.length;
  // archived lists aren't shopped from (Shopping leaves them out)
  const opensList = complete || !!currentList?.archived;
  const priced = best?.stores.length && best.stores.some((s) => s.items.length) ? best : undefined;
  const amount = priced ? formatDenars(priced.total, locale) : null;
  return (
    <View className="overflow-hidden rounded-[18px] p-5" style={{ backgroundColor: '#123d32' }}>
      {empty ? (
        <View className="flex-row items-center">
          <View className="flex-1 gap-2">
            <Text className="text-2xl font-bold leading-7 text-paper">{isSaved?name:t('Dashboard.start')}</Text>
            <Text className="text-sm leading-5 text-paper">{t('Dashboard.intro')}</Text>
            <Pressable
              accessibilityRole="button"
              onPress={() => router.navigate('/search')}
              className="mt-2 self-start rounded-xl bg-paper px-4 py-3 active:opacity-80"
            >
              <Text className="font-semibold text-ink">{t(isSaved?'Home.listAction':'Dashboard.create')} →</Text>
            </Pressable>
          </View>
          <View style={{ width: '40%', aspectRatio: 0.92 }}>
            <BasketArt />
          </View>
        </View>
      ) : (
        <>
          <Pressable
            accessibilityRole="link"
            onPress={() => router.navigate('/list')}
            className="gap-2 active:opacity-80"
          >
            <View className="flex-row items-center justify-between gap-2">
              <Text numberOfLines={1} className="flex-1 text-sm font-semibold text-paper">
                {name} ↗
              </Text>
              <Text className="text-xs text-paper">
                {t('Today.progress', { done: items.length - pending.length, total: items.length })}
              </Text>
            </View>
            <View className="h-1 overflow-hidden rounded-full bg-[#376457]">
              <View
                className="h-1 bg-[#6ee7b7]"
                style={{ width: `${((items.length - pending.length) / items.length) * 100}%` }}
              />
            </View>
            <View className="flex-row items-center justify-between gap-2">
              <View className="flex-1">
                {amount && <Text className="text-xs text-paper">{t('Dashboard.remaining')}</Text>}
                <Text
                  numberOfLines={2}
                  className={amount ? 'text-3xl font-bold text-paper' : 'text-xl font-semibold text-paper'}
                >
                  {complete
                    ? t('Dashboard.done')
                    : (amount ??
                      pending
                        .slice(0, 2)
                        .map((i) => (locale === 'en' && i.nameEn) || i.name)
                        .join(' · '))}
                </Text>
              </View>
              {photos.length > 0 && (
                <View className="flex-row pl-2">
                  {photos.map((i) => (
                    <View
                      key={i.id}
                      className="-ml-2 h-10 w-10 overflow-hidden rounded-full border-2 border-[#123d32] bg-white p-1"
                    >
                      <Image source={{ uri: i.imageUrl }} contentFit="contain" style={{ flex: 1 }} />
                    </View>
                  ))}
                </View>
              )}
            </View>
            {priced && !complete && (
              <View className="flex-row items-center gap-2">
                {priced.stores.map((s) => (
                  <ChainLogo key={s.storeId} chain={s.chain} size={18} />
                ))}
                <Text numberOfLines={1} className="flex-1 text-sm text-paper">
                  {priced.stores.map((s) => s.chain.name).join(' + ')}
                </Text>
              </View>
            )}
            {priced?.missing.length && !complete ? (
              <Text className="text-sm text-paper">{t('Home.missingCount', { count: priced.missing.length })}</Text>
            ) : null}
            {mix?.saved && !complete ? (
              <Text className="font-semibold text-[#6ee7b7]">
                {t('Dashboard.save', { amount: formatDenars(mix.saved, locale), count: mix.plan.stores.length })}
              </Text>
            ) : null}
          </Pressable>
          <Pressable
            accessibilityRole="button"
            onPress={() =>
              opensList
                ? router.navigate('/list')
                : router.push(isSaved && currentListId ? { pathname: '/shop', params: { list: currentListId } } : '/shop')
            }
            className="mt-4 items-center rounded-xl bg-paper py-3 active:opacity-80"
          >
            <Text className="font-semibold text-ink">{t(opensList ? 'Dashboard.open' : 'List.whereToBuy')} →</Text>
          </Pressable>
        </>
      )}
    </View>
  );
};
