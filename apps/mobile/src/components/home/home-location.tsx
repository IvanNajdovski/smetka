import { useShopPrefs } from '@/hooks/use-shop-prefs/use-shop-prefs.hook';
import { ActivityIndicator, Modal, Pressable, Text, View } from 'react-native';
import { SafeAreaProvider, SafeAreaView } from 'react-native-safe-area-context';
import { useTranslations } from 'use-intl';
import type { TShopPlace } from '@smetka/shared-types';
import { PlaceTabs } from '@/components/navigation/place-tabs/place-tabs.component';
import { savedShopPlace, shopPlacePatch } from '@/utils/helpers/shop-place.helpers';
import type { Place } from './home-place';

interface Props {
  place?: Place;
  loading: boolean;
  onChoose: (p: Place) => void;
  onClose: () => void;
}
export function HomeLocation({ place, loading, onChoose, onClose }: Props) {
  const t = useTranslations();
  // saved as the one shopping place
  const { settings, current, savePrefs } = useShopPrefs();
  const { update, ready, shop, town } = settings;
  const choose = (picked: TShopPlace) => {
    if (ready) update(shopPlacePatch(picked));
    onChoose('town' in picked ? { town: picked.town } : { lat: picked.lat, lng: picked.lng });
  };
  return (
    <Modal visible onRequestClose={onClose} animationType="slide">
      <SafeAreaProvider>
        <SafeAreaView className="flex-1 bg-background">
          <View className="flex-row items-center justify-between px-5 py-4">
            <Text className="text-xl font-semibold text-foreground">{t('YourLocation.title')}</Text>
            <Pressable hitSlop={10} accessibilityRole="button" onPress={onClose}>
              <Text className="text-teal">{t('Common.close')}</Text>
            </Pressable>
          </View>
          {loading ? (
            <ActivityIndicator />
          ) : (
            <>
              {place ? <Text className="px-5 pb-4 text-slate">{t('Dashboard.noPins')}</Text> : null}
              <PlaceTabs place={savedShopPlace(shop, town)} onChange={choose} maxKm={current.maxKm} onMaxKm={(maxKm) => savePrefs({ maxKm })} />
            </>
          )}
        </SafeAreaView>
      </SafeAreaProvider>
    </Modal>
  );
}
