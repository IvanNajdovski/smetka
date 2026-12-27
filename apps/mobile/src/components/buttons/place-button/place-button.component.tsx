import { useState } from 'react';
import { Modal, Pressable, Text, View } from 'react-native';
import { SafeAreaProvider, SafeAreaView } from 'react-native-safe-area-context';
import { useTranslations } from 'use-intl';

import { AppIcon } from '@/components/icons/app-icon/app-icon.component';
import { AppIconEnum } from '@/components/icons/app-icon/app-icon.types';
import { PlaceTabs } from '@/components/navigation/place-tabs/place-tabs.component';
import { PlaceKindEnum, placeKind } from '@/utils/helpers/shop-place.helpers';

import type { IPlaceButtonProps } from './place-button.types';

// The place in one row, inside Shopping: opens "Your location" full screen,
// and a choice there comes back here
export const PlaceButton = ({ place, onChange, maxKm, onMaxKm }: IPlaceButtonProps) => {
  const t = useTranslations('YourLocation');
  const common = useTranslations('Common');
  const [isOpen, setIsOpen] = useState(false);
  const kind = placeKind(place);
  const name =
    place && 'town' in place
      ? place.town
      : t(kind === PlaceKindEnum.Map ? 'chosen' : kind === PlaceKindEnum.Current ? 'current' : 'none');

  return (
    <>
      <Pressable
        accessibilityRole="button"
        onPress={() => setIsOpen(true)}
        className="flex-row items-center gap-3 rounded-control border border-teal bg-teal-soft p-3 active:opacity-70"
      >
        <AppIcon name={AppIconEnum.Pin} token="teal" size={20} />
        <Text numberOfLines={1} className="flex-1 text-base font-medium text-foreground">
          {name}
          {maxKm && place && 'lat' in place ? ` · ${t('km', { km: maxKm })}` : ''}
        </Text>
        <AppIcon name={AppIconEnum.ChevronRight} token="teal" size={20} />
      </Pressable>
      {isOpen ? (
        <Modal visible onRequestClose={() => setIsOpen(false)} animationType="slide">
          <SafeAreaProvider>
            <SafeAreaView className="flex-1 bg-background">
              <View className="flex-row items-center justify-between gap-3 px-5 py-4">
                <Text accessibilityRole="header" className="flex-1 text-lg font-semibold text-foreground">
                  {t('title')}
                </Text>
                <Pressable accessibilityRole="button" hitSlop={10} onPress={() => setIsOpen(false)}>
                  <Text className="text-teal">{common('close')}</Text>
                </Pressable>
              </View>
              <PlaceTabs
                place={place}
                maxKm={maxKm}
                onMaxKm={onMaxKm}
                onChange={(next) => {
                  setIsOpen(false);
                  onChange(next);
                }}
              />
            </SafeAreaView>
          </SafeAreaProvider>
        </Modal>
      ) : null}
    </>
  );
};
