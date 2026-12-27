import { useState } from 'react';
import { Pressable, Text } from 'react-native';
import { useTranslations } from 'use-intl';

import { useChainDirectoryQuery } from '@/api/queries/landing/landing.queries';
import { ShopPrefsSheet } from '@/components/lists/shop-prefs-sheet/shop-prefs-sheet.component';
import { useLocale } from '@/context/locale/useLocale.hook';
import { formatDenars } from '@/utils/helpers/format.helpers';
import { isPinPlace } from '@/utils/helpers/shop-place.helpers';

import type { IShopLocationBarProps } from './shop-location-bar.types';

// Where and how we shop in one line, under Shopping's title (apps/web's
// shop-location-bar): "Скопје · 3 km · 16 markets · Budget 2.000 ден ⚙".
// Tapping it opens the prefs sheet, which saves each change at once.
export const ShopLocationBar = ({ shop, budget, onBudget }: IShopLocationBarProps) => {
  const t = useTranslations('ShopPrefs');
  const placeT = useTranslations('YourLocation');
  const shopT = useTranslations('Shop');
  const { locale } = useLocale();
  const directory = useChainDirectoryQuery();
  const [isOpen, setIsOpen] = useState(false);

  const { prefs, place, result } = shop;
  const chains = directory.data?.chains ?? [];
  const markets = Math.max(
    0,
    chains.length - (prefs.excludedChainIds ?? []).filter((id) => chains.some((c) => c.chain.id === id)).length,
  );
  const placeName = result?.town ?? (place && 'town' in place ? place.town : isPinPlace(place) ? placeT('chosen') : t('placeNear'));
  const line = !place
    ? placeT('title')
    : 'lat' in place && prefs.maxKm
      ? t('placeLine', { place: placeName, km: prefs.maxKm, markets })
      : t('placeLineAny', { place: placeName, markets });
  const budgetText = budget ? ` · ${shopT('budgetShort', { amount: formatDenars(budget, locale) })}` : '';

  return (
    <>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={t('sheetTitle')}
        onPress={() => setIsOpen(true)}
        hitSlop={6}
        className="min-h-10 flex-row items-center rounded-control border border-line bg-surface px-3"
      >
        <Text numberOfLines={1} className="flex-1 text-sm font-medium text-teal">
          {line}
          {budgetText}
        </Text>
        <Text className="text-base text-slate"> ⚙</Text>
      </Pressable>
      {isOpen ? (
        <ShopPrefsSheet
          prefs={prefs}
          onChange={shop.savePrefs}
          budget={budget}
          onBudget={onBudget}
          onClose={() => setIsOpen(false)}
        />
      ) : null}
    </>
  );
};
