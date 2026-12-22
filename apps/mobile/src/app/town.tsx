import { useUserSettings } from '@/api/queries/user-settings/user-settings.queries';
import { router } from 'expo-router';
import { ActivityIndicator, FlatList, Pressable, Text } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useTranslations } from 'use-intl';

import { useShopTownsQuery } from '@/api/queries/shop/shop.queries';
import { FormBanner } from '@/components/inputs/form-banner/form-banner.component';
import { savedShopPlace, shopPlacePatch } from '@/utils/helpers/shop-place.helpers';

// Home's place picker: the town is saved as the one shopping place, so it
// replaces a location saved on Shopping (and Shopping plans from it)
const TownScreen = () => {
  const t = useTranslations();
  const townsQuery = useShopTownsQuery(true);

  const { town: savedTown, shop, loaded, update, busy } = useUserSettings();
  const place = savedShopPlace(shop, savedTown);
  const town = place && 'town' in place ? place.town : undefined;
  const handlePick = (next?: string) => {
    // before the settings load, saving would wipe the other shopping prefs
    if (busy || !loaded) return;
    update(shopPlacePatch(shop, next ? { town: next } : undefined), { onSuccess: () => router.back() });
  };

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
            {/* a saved GPS location too: it stays where it was taken until cleared */}
            {place ? (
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
