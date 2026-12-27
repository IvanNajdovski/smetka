import { router } from 'expo-router';
import { ActivityIndicator, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useTranslations } from 'use-intl';

import { ActionButton } from '@/components/buttons/action-button/action-button.component';
import { FormBanner } from '@/components/inputs/form-banner/form-banner.component';
import { PlaceTabs } from '@/components/navigation/place-tabs/place-tabs.component';
import { useShopPrefs } from '@/hooks/use-shop-prefs/use-shop-prefs.hook';
import { savedShopPlace, shopPlacePatch } from '@/utils/helpers/shop-place.helpers';

// "Your location", from Home, its map and Profile: the choice is saved as
// the one shopping place (Shopping plans from it too) and goes back
const YourLocationScreen = () => {
  const t = useTranslations();
  const { settings, current, savePrefs } = useShopPrefs();
  const { town, shop, loaded, update, busy, error, retry } = settings;

  return (
    <SafeAreaView edges={['bottom']} className="flex-1 bg-background pt-3">
      {loaded ? (
        <PlaceTabs
          place={savedShopPlace(shop, town)}
          disabled={busy}
          maxKm={current.maxKm}
          onMaxKm={(maxKm) => savePrefs({ maxKm })}
          onChange={(place) => update(shopPlacePatch(place), { onSuccess: () => router.back() })}
        />
      ) : error ? (
        <View className="gap-3 px-5">
          <FormBanner tone="error">{t('YourLocation.settingsError')}</FormBanner>
          <ActionButton variant="secondary" label={t('Search.retry')} onPress={retry} />
        </View>
      ) : (
        // not before the settings load: which tab to open isn't known yet
        <ActivityIndicator className="py-6 text-teal" />
      )}
    </SafeAreaView>
  );
};

export default YourLocationScreen;
