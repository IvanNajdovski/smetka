import { useState } from 'react';
import { ActivityIndicator, Pressable, Text, View } from 'react-native';
import { useTranslations } from 'use-intl';

import { ActionButton } from '@/components/buttons/action-button/action-button.component';
import { FormBanner } from '@/components/inputs/form-banner/form-banner.component';
import { AppIconEnum } from '@/components/icons/app-icon/app-icon.types';
import { PlacePinModal } from '@/components/modals/place-pin-modal/place-pin-modal.component';
import { LocationResultEnum } from '@/utils/services/location.services';

import type { IShopPlacePickerProps } from './shop-place-picker.types';

// "Where to buy"'s first step: the user's location (asked only on tap), a pin on the map or a town
export const ShopPlacePicker = ({
  hideIntro,
  towns,
  savedTown,
  isTownsLoading,
  hasTownsError,
  onRetryTowns,
  isLocating,
  locationError,
  onUseLocation,
  onPickTown,
  onPickPin,
}: IShopPlacePickerProps) => {
  const t = useTranslations('Plan');
  const pinT = useTranslations('PlacePin');
  const [isPinOpen, setIsPinOpen] = useState(false);

  // the town picked last time comes first
  const sorted = [...(towns ?? [])].sort((a, b) => Number(b.town === savedTown) - Number(a.town === savedTown));

  return (
    <View className="gap-4">
      {!hideIntro && <Text className="text-base text-foreground">{t('intro')}</Text>}
      <ActionButton label={t('useLocation')} loading={isLocating} loadingLabel={t('locating')} onPress={onUseLocation} />
      <ActionButton
        variant="secondary"
        icon={AppIconEnum.Map}
        label={pinT('open')}
        onPress={() => setIsPinOpen(true)}
      />
      {isPinOpen ? (
        <PlacePinModal
          place={savedTown ? { town: savedTown } : undefined}
          onPin={(point) => {
            setIsPinOpen(false);
            onPickPin(point);
          }}
          onClose={() => setIsPinOpen(false)}
        />
      ) : null}
      {locationError ? (
        <FormBanner tone="warning">
          {locationError === LocationResultEnum.Denied ? t('locationDenied') : t('locationFailed')}
        </FormBanner>
      ) : null}
      <Text className="pt-2 text-sm font-medium text-foreground">{t('orTown')}</Text>
      {isTownsLoading ? <ActivityIndicator className="self-start text-teal" /> : null}
      {hasTownsError ? (
        <>
          <FormBanner tone="error">{t('townsLoadError')}</FormBanner>
          <ActionButton variant="secondary" label={t('tryAgain')} onPress={onRetryTowns} />
        </>
      ) : null}
      {towns && towns.length === 0 ? <Text className="text-sm text-slate">{t('noTowns')}</Text> : null}
      <View className="gap-0">
        {sorted.map((town) => (
          <Pressable
            key={town.town}
            accessibilityRole="button"
            onPress={() => onPickTown(town)}
            className="flex-row items-center justify-between border-b border-line py-3 active:bg-surface"
          >
            <Text className={`text-base text-foreground ${town.town === savedTown ? 'font-semibold' : ''}`}>{town.town}</Text>
            <Text className="text-sm text-slate">{t('storesInTown', { count: town.stores })}</Text>
          </Pressable>
        ))}
      </View>
    </View>
  );
};
