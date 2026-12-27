import { useState } from 'react';
import { Pressable, Text, View } from 'react-native';
import { useTranslations } from 'use-intl';

import { ActionButton } from '@/components/buttons/action-button/action-button.component';
import { AppIcon } from '@/components/icons/app-icon/app-icon.component';
import { AppIconEnum } from '@/components/icons/app-icon/app-icon.types';
import { DistanceChips } from '@/components/inputs/distance-chips/distance-chips.component';
import { FormBanner } from '@/components/inputs/form-banner/form-banner.component';
import { TownList } from '@/components/lists/town-list/town-list.component';
import { PlaceMap } from '@/components/maps/place-map/place-map.component';
import { PlaceKindEnum, placeKind } from '@/utils/helpers/shop-place.helpers';
import { LivePlaceServices } from '@/utils/services/live-place.services';
import { LocationResultEnum } from '@/utils/services/location.services';

import type { IPlaceTabsProps } from './place-tabs.types';

const TABS = [
  { kind: PlaceKindEnum.Current, label: 'tabCurrent' },
  { kind: PlaceKindEnum.Map, label: 'tabMap' },
  { kind: PlaceKindEnum.Town, label: 'tabTown' },
] as const;

// "Your location" (apps/web's place-tabs): near me, on the map, or a town.
// Opens on the tab of the place saved. Near me finds the phone at once (the
// tap is what asks for permission); the map waits for Confirm, a town for a
// tap. The caller saves the answer and goes back; the distance is saved as
// it's tapped, and stays.
export const PlaceTabs = ({ place, onChange, maxKm, onMaxKm, disabled = false }: IPlaceTabsProps) => {
  const t = useTranslations('YourLocation');
  const saved = placeKind(place);
  const [tab, setTab] = useState(saved ?? PlaceKindEnum.Current);
  const [isLocating, setIsLocating] = useState(false);
  const [error, setError] = useState<LocationResultEnum>();
  const isDisabled = disabled || isLocating;

  const locate = async () => {
    setError(undefined);
    setIsLocating(true);
    const result = await LivePlaceServices.locate();
    setIsLocating(false);
    if (result.status === LocationResultEnum.Ok) onChange({ lat: result.lat, lng: result.lng, label: 'gps' });
    else setError(result.status);
  };
  const openTab = (next: PlaceKindEnum) => {
    if (next === tab) return;
    setTab(next);
    setError(undefined);
    if (next === PlaceKindEnum.Current) void locate();
  };

  return (
    <View className="flex-1">
      <View accessibilityRole="tablist" className="mx-5 mb-4 flex-row rounded-control border border-line bg-surface p-1">
        {TABS.map(({ kind, label }) => (
          <Pressable
            key={kind}
            accessibilityRole="tab"
            accessibilityState={{ selected: kind === tab, disabled: isDisabled }}
            disabled={isDisabled}
            onPress={() => openTab(kind)}
            className={`min-h-11 flex-1 items-center justify-center rounded-control px-1 ${kind === tab ? 'bg-teal' : ''}`}
          >
            <Text
              numberOfLines={1}
              className={`text-sm font-semibold ${kind === tab ? 'text-surface' : 'text-foreground'}`}
            >
              {t(label)}
            </Text>
          </Pressable>
        ))}
      </View>
      {/* a town shows all its stores */}
      {tab === PlaceKindEnum.Town ? null : <DistanceChips value={maxKm} onChange={onMaxKm} />}
      {tab === PlaceKindEnum.Current ? (
        <View className="items-center gap-4 px-5 pt-6">
          <AppIcon name={AppIconEnum.Pin} token="teal" size={48} />
          <Text className="text-center text-lg font-semibold text-foreground">{t('currentTitle')}</Text>
          <Text className="text-center text-base text-slate">
            {t(saved === PlaceKindEnum.Current ? 'currentOn' : 'currentText')}
          </Text>
          <View className="gap-3 self-stretch">
            {error ? (
              <FormBanner tone="warning">{t(error === LocationResultEnum.Denied ? 'denied' : 'failed')}</FormBanner>
            ) : null}
            <ActionButton
              label={t(saved === PlaceKindEnum.Current ? 'refresh' : 'use')}
              loading={isLocating}
              loadingLabel={t('locating')}
              disabled={disabled}
              onPress={() => void locate()}
            />
          </View>
        </View>
      ) : tab === PlaceKindEnum.Map ? (
        <PlaceMap place={place} maxKm={maxKm} disabled={disabled} onConfirm={onChange} />
      ) : (
        <TownList
          town={place && 'town' in place ? place.town : undefined}
          disabled={disabled}
          onPick={(town) => onChange({ town })}
        />
      )}
    </View>
  );
};
