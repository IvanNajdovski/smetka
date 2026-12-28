import { ProductActions } from '@/components/buttons/product-actions/product-actions.component';
import { useShoppingList } from '@/context/shopping-list/useShoppingList.hook';
import { Alert, Linking, Pressable, Switch, Text, View } from 'react-native';
import { useTranslations } from 'use-intl';
import { openDayNote, quantityLabel } from '@smetka/api-client';

import { ChainLogo } from '@/components/indicators/chain-logo/chain-logo.component';
import { useLocale } from '@/context/locale/useLocale.hook';
import { formatDenars } from '@/utils/helpers/format.helpers';
import { localName } from '@/utils/helpers/locale-name.helpers';

import type { IPlanStopCardProps } from './plan-stop-card.types';

// One store of a "where to buy" plan: chain, address, distance, what to buy there
export const PlanStopCard = ({ store, stop, closest }: IPlanStopCardProps) => {
  const { items, toggleChecked } = useShoppingList();
  const today = useTranslations('Today');
  const checked = new Set(items.filter((i) => i.checked).map((i) => i.id));
  const { locale } = useLocale();
  const t = useTranslations('Plan');
  const to = useTranslations('OpenDay');
  const openNote = openDayNote(store.openDay, new Date());
  // the switch's line: which store it is about, how far, what it costs
  const closestLine = closest
    ? [
        closest.isOn ? t('insteadOf', { store: closest.usual.name }) : closest.nearest.name,
        !closest.isOn && closest.nearest.distanceKm !== undefined
          ? t('away', { km: closest.nearest.distanceKm.toFixed(1) })
          : undefined,
        closest.extra === 0
          ? t('closestSame')
          : t(closest.extra > 0 ? 'closestMore' : 'closestLess', { amount: formatDenars(Math.abs(closest.extra), locale) }),
      ]
        .filter(Boolean)
        .join(' · ')
    : undefined;

  return (
    <View className="gap-2 rounded-card border border-line p-4">
      <View className="flex-row items-center gap-3">
        {stop ? <Text className="text-base font-medium text-foreground">{stop}.</Text> : null}
        <ChainLogo chain={store.chain} size={28} />
        <View className="flex-1">
          {/* the logo says which chain; the name only when it adds to it */}
          {store.name !== store.chain.name ? (
            <Text className="text-base font-medium text-foreground">{store.name}</Text>
          ) : null}
          <Text className="text-xs text-slate">
            {[
              store.address,
              store.town,
              store.distanceKm !== undefined ? t('away', { km: store.distanceKm.toFixed(1) }) : undefined,
            ]
              .filter(Boolean)
              .join(' · ')}
          </Text>
          {openNote ? (
            <Text className={`text-xs ${openNote.tone === 'warning' ? 'text-amber' : 'text-slate'}`}>
              {to(openNote.key, { time: openNote.time ?? '' })}
            </Text>
          ) : null}
        </View>
        {/* a single stop's sum is the trip's total, already on the option */}
        {stop ? (
          <Text className="text-base font-semibold text-foreground">{formatDenars(store.subtotal, locale)}</Text>
        ) : null}
      </View>
      {closest ? (
        <View className="flex-row items-center justify-between gap-3">
          <View className="flex-1">
            <Text className="text-sm font-medium text-foreground">{t('closestStore')}</Text>
            <Text className="text-xs text-slate">{closestLine}</Text>
          </View>
          <Switch
            accessibilityLabel={`${t('closestStore')}: ${closestLine}`}
            value={closest.isOn}
            onValueChange={closest.onToggle}
          />
        </View>
      ) : store.distanceKm !== undefined ? (
        <Text className="text-xs text-slate">{t('alreadyClosest', { chain: store.chain.name })}</Text>
      ) : null}
      {store.lat != null && store.lng != null ? (
        <Pressable
          accessibilityRole="link"
          onPress={() =>
            void Linking.openURL(`https://www.google.com/maps/dir/?api=1&destination=${store.lat},${store.lng}`).catch(
              () => Alert.alert(today('mapError')),
            )
          }
          className="py-2"
        >
          <Text className="font-medium text-teal">{today('directions')} ↗</Text>
        </Pressable>
      ) : null}
      {store.items.map((item) => (
        <View key={item.goldProductId} className="flex-row items-center gap-2 border-t border-line">
          <Pressable
            accessibilityRole="checkbox"
            accessibilityState={{ checked: checked.has(item.goldProductId) }}
            onPress={() => toggleChecked(item.goldProductId)}
            className="min-h-12 flex-1 flex-row items-center justify-between gap-3 py-2"
          >
            <View className="h-7 w-7 items-center justify-center rounded-lg border border-teal">
              {checked.has(item.goldProductId) ? <Text className="text-teal">✓</Text> : null}
            </View>
            <Text
              numberOfLines={2}
              className={
                checked.has(item.goldProductId)
                  ? 'flex-1 text-sm text-slate line-through'
                  : 'flex-1 text-sm text-foreground'
              }
            >
              {[
                quantityLabel({ qty: item.quantity ?? 1, byWeight: item.byWeight }, locale),
                localName(locale, { mk: item.name, en: item.nameEn }),
              ]
                .filter(Boolean)
                .join(' ')}
            </Text>
            {item.price !== undefined ? (
              <Text
                className={`text-sm ${item.regularPrice !== undefined && item.regularPrice > item.price ? 'text-teal' : 'text-foreground'}`}
              >
                {formatDenars(item.price * (item.quantity ?? 1), locale)}
              </Text>
            ) : null}
          </Pressable>
          <ProductActions
            details={item}
            goldProductId={item.goldProductId}
            name={localName(locale, { mk: item.name, en: item.nameEn })}
          />
        </View>
      ))}
    </View>
  );
};
