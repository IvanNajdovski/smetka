import { useUserSettings } from '@/api/queries/user-settings/user-settings.queries';
import { useState } from 'react';
import { ActivityIndicator, Modal, Pressable, ScrollView, Text, View } from 'react-native';
import { SafeAreaProvider, SafeAreaView } from 'react-native-safe-area-context';
import { useTranslations } from 'use-intl';
import { useShopTownsQuery } from '@/api/queries/shop/shop.queries';
import { ShopPlacePicker } from '@/components/lists/shop-place-picker/shop-place-picker.component';
import { LivePlaceServices } from '@/utils/services/live-place.services';
import { LocationResultEnum } from '@/utils/services/location.services';
import { shopPlacePatch } from '@/utils/helpers/shop-place.helpers';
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
  const { update, ready } = useUserSettings();
  const towns = useShopTownsQuery(true);
  const [locating, setLocating] = useState(false);
  const [error, setError] = useState<LocationResultEnum>();
  const locate = async () => {
    setLocating(true);
    const result = await LivePlaceServices.locate();
    setLocating(false);
    if (result.status !== LocationResultEnum.Ok) {
      setError(result.status);
      return;
    }
    if (ready) update(shopPlacePatch({ lat: result.lat, lng: result.lng, label: 'gps' }));
    onChoose({ lat: result.lat, lng: result.lng });
  };
  return (
    <Modal visible onRequestClose={onClose} animationType="slide">
      <SafeAreaProvider>
        <SafeAreaView className="flex-1 bg-background">
          <View className="flex-row items-center justify-between px-5 py-4">
            <Text className="text-xl font-semibold text-foreground">{t('Dashboard.map')}</Text>
            <Pressable hitSlop={10} accessibilityRole="button" onPress={onClose}>
              <Text className="text-teal">{t('Common.close')}</Text>
            </Pressable>
          </View>
          <ScrollView contentContainerClassName="gap-4 px-5 pb-8">
            {loading ? (
              <ActivityIndicator />
            ) : place ? (
              <Text className="text-slate">{t('Dashboard.noPins')}</Text>
            ) : null}
            <ShopPlacePicker
              hideIntro
              towns={towns.data}
              isTownsLoading={towns.isLoading}
              hasTownsError={towns.isError}
              onRetryTowns={() => void towns.refetch()}
              isLocating={locating}
              locationError={error}
              onUseLocation={locate}
              onPickTown={({ town }) => {
                if (ready) update(shopPlacePatch({ town }));
                onChoose({ town });
              }}
              onPickPin={(point) => {
                if (ready) update(shopPlacePatch(point));
                onChoose(point);
              }}
            />
          </ScrollView>
        </SafeAreaView>
      </SafeAreaProvider>
    </Modal>
  );
}
