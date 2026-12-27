import { useEffect, useMemo, useState } from 'react';
import { Text, View } from 'react-native';
import { useTranslations } from 'use-intl';

import { useShopTownsQuery } from '@/api/queries/shop/shop.queries';
import { ActionButton } from '@/components/buttons/action-button/action-button.component';
import { RouteMap } from '@/components/maps/route-map.component';
import type { Point } from '@/components/maps/route.helpers';
import { isPhonePlace, LivePlaceServices } from '@/utils/services/live-place.services';

import { COUNTRY, pinFrom } from './place-map.helpers';
import type { IPlaceMapProps } from './place-map.types';

// "Your location"'s map tab: the pin stays in the middle; a tap brings that
// spot to it, or the map is moved under it. Opens on the pin or town saved,
// else where the phone is (never asks for it), else on the whole country,
// where a place can be confirmed once the map is close enough.
export const PlaceMap = ({ place, onConfirm, maxKm, disabled = false }: IPlaceMapProps) => {
  const t = useTranslations('YourLocation');
  const town = place && 'town' in place ? place.town : undefined;
  const towns = useShopTownsQuery(!!town);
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
    const known = isPhone ? phone : town ? towns.data?.find((x) => x.town === town) : place;
    return known && 'lat' in known && known.lat != null && known.lng != null
      ? [{ lat: known.lat, lng: known.lng }]
      : COUNTRY;
  }, [isPhone, phone, place, town, towns.data]);
  const pin = centre && pinFrom(centre.point, centre.zoom);

  return (
    <View className="flex-1">
      {/* room for two lines, so the map keeps its size as the hint changes */}
      <Text className="mb-3 min-h-10 px-5 text-sm text-slate">{t(centre && !pin ? 'mapCloser' : 'mapHelp')}</Text>
      <RouteMap
        // it opens once: a place found later is a new map
        key={from.map((p) => `${p.lat},${p.lng}`).join('|')}
        stops={[]}
        nearby={[]}
        radiusKm={maxKm}
        pick={{ from, onMove: (point, zoom) => setCentre({ point, zoom }) }}
      />
      <View className="p-4">
        <ActionButton
          label={t('mapConfirm')}
          disabled={disabled || !pin}
          onPress={() => {
            if (pin) onConfirm(pin);
          }}
        />
      </View>
    </View>
  );
};
