import { router } from 'expo-router';
import { useEffect, useState } from 'react';
import { ActivityIndicator, FlatList, Pressable, Text } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useTranslations } from 'use-intl';

import { useShopTownsQuery } from '@/api/queries/shop/shop.queries';
import { FormBanner } from '@/components/inputs/form-banner/form-banner.component';
import { SHOP_TOWN_STORAGE_KEY } from '@/utils/constants/storage.constants';
import { StorageServices } from '@/utils/services/storage.services';

// Me > Town: the town "Where to buy" uses when location is off (the same
// saved pick the plan screen remembers)
const TownScreen = () => {
  const t = useTranslations();
  const townsQuery = useShopTownsQuery(true);

  const [town, setTown] = useState<string>();

  const handlePick = (next?: string) => {
    if (next) void StorageServices.set(SHOP_TOWN_STORAGE_KEY, next);
    else void StorageServices.delete(SHOP_TOWN_STORAGE_KEY);
    router.back();
  };

  useEffect(() => {
    void StorageServices.get<string>(SHOP_TOWN_STORAGE_KEY).then((saved) => setTown(saved ?? undefined));
  }, []);

  return (
    <SafeAreaView edges={['bottom']} className="flex-1 bg-background">
      <FlatList
        data={townsQuery.data ?? []}
        keyExtractor={(item) => item.town}
        contentContainerClassName="flex-grow px-5 pb-6 pt-2"
        ListHeaderComponent={
          <>
            <Text className="py-2 text-sm text-slate">{t('Me.townHint')}</Text>
            {townsQuery.isError ? <FormBanner tone="error">{t('Town.loadError')}</FormBanner> : null}
            {town ? (
              <Pressable accessibilityRole="button" onPress={() => handlePick()} className="border-b border-line py-3">
                <Text className="text-base text-slate">{t('Town.clear')}</Text>
              </Pressable>
            ) : null}
          </>
        }
        renderItem={({ item }) => (
          <Pressable
            accessibilityRole="radio"
            accessibilityState={{ checked: item.town === town }}
            onPress={() => handlePick(item.town)}
            className="flex-row items-center justify-between border-b border-line py-3 active:bg-surface"
          >
            <Text className={`text-base ${item.town === town ? 'font-semibold text-teal' : 'text-foreground'}`}>{item.town}</Text>
            <Text className="text-sm text-slate">{t('Plan.storesInTown', { count: item.stores })}</Text>
          </Pressable>
        )}
        ListEmptyComponent={
          townsQuery.isLoading ? (
            <ActivityIndicator className="py-6 text-teal" />
          ) : !townsQuery.isError ? (
            <Text className="py-6 text-base text-slate">{t('Town.none')}</Text>
          ) : null
        }
      />
    </SafeAreaView>
  );
};

export default TownScreen;
