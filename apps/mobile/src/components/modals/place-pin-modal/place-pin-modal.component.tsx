import { useEffect, useMemo, useState } from 'react';
import { Modal, Pressable, Text, View } from 'react-native';
import { SafeAreaProvider, SafeAreaView } from 'react-native-safe-area-context';
import { useTranslations } from 'use-intl';

import { useChainDirectoryQuery } from '@/api/queries/landing/landing.queries';
import { ActionButton } from '@/components/buttons/action-button/action-button.component';
import { townMiddle } from '@/components/home/home-place';
import { RouteMap } from '@/components/maps/route-map.component';
import type { Point } from '@/components/maps/route.helpers';
import { isPhonePlace, LivePlaceServices } from '@/utils/services/live-place.services';

import { COUNTRY, pinFrom } from './place-pin-modal.helpers';
import type { IPlacePinModalProps } from './place-pin-modal.types';

// A pin for where the shopper starts (the site's shop-pin-modal): it stays in
// the middle and the map moves under it. Opens on the pin or town saved, else
// where the phone is (never asks for it), else on the whole country, where
// the pin can be used once the map is close enough.
export const PlacePinModal = ({ place, onPin, onClose }: IPlacePinModalProps) => {
  const t = useTranslations('PlacePin');
  const common = useTranslations('Common');
  const directory = useChainDirectoryQuery();
  const [phone, setPhone] = useState<Point>();
  const [centre, setCentre] = useState<{ point: Point; zoom: number }>();
  const isPhone = isPhonePlace(place);

  useEffect(() => {
    if (!isPhone) return;
    let active = true;
    void LivePlaceServices.read().then((found) => {
      if (active) setPhone(found);
    });
    return () => {
      active = false;
    };
  }, [isPhone]);

  const from = useMemo(() => {
    const known = isPhone
      ? phone
      : place && 'town' in place
        ? townMiddle(directory.data, place.town)
        : place && { lat: place.lat, lng: place.lng };
    return known ? [known] : COUNTRY;
  }, [isPhone, phone, place, directory.data]);
  const pin = centre && pinFrom(centre.point, centre.zoom);

  return (
    <Modal visible onRequestClose={onClose} animationType="slide">
      <SafeAreaProvider>
        <SafeAreaView className="flex-1 bg-background">
          <View className="flex-row items-center justify-between gap-3 px-5 py-4">
            <Text accessibilityRole="header" className="flex-1 text-lg font-semibold text-foreground">
              {t('title')}
            </Text>
            <Pressable accessibilityRole="button" hitSlop={10} onPress={onClose}>
              <Text className="text-teal">{common('close')}</Text>
            </Pressable>
          </View>
          <Text className="px-5 pb-3 text-sm text-slate">{t('hint')}</Text>
          <RouteMap
            // it opens once: a place found later is a new map
            key={from.map((p) => `${p.lat},${p.lng}`).join('|')}
            stops={[]}
            nearby={[]}
            pick={{ from, onMove: (point, zoom) => setCentre({ point, zoom }) }}
          />
          <View className="gap-2 p-4">
            {centre && !pin ? <Text className="text-center text-sm text-slate">{t('closer')}</Text> : null}
            <ActionButton
              label={t('save')}
              disabled={!pin}
              onPress={() => {
                if (pin) onPin(pin);
              }}
            />
          </View>
        </SafeAreaView>
      </SafeAreaProvider>
    </Modal>
  );
};
