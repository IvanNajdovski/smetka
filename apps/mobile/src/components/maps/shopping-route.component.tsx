import type { IShopPlanStore } from '@smetka/shared-types';
import { useState } from 'react';
import { Alert, Linking, Modal, Pressable, ScrollView, Text, View } from 'react-native';
import { SafeAreaView, SafeAreaProvider } from 'react-native-safe-area-context';
import { useTranslations } from 'use-intl';
import { useShopRouteQuery } from '@/api/queries/shop/shop.queries';
import { ActionButton } from '@/components/buttons/action-button/action-button.component';
import { PlanStopCard } from '@/components/cards/plan-stop-card/plan-stop-card.component';
import type { IStopClosest } from '@/components/cards/plan-stop-card/plan-stop-card.types';
import { useShownByDefault } from '@/hooks/use-shown-by-default/use-shown-by-default.hook';
import { SHOP_ROUTE_HIDDEN_STORAGE_KEY } from '@/utils/constants/storage.constants';
import { formatDenars } from '@/utils/helpers/format.helpers';
import { RouteMap } from './route-map.component';
import { directions, pinned, type Point } from './route.helpers';

interface Props {
  start?: Point;
  stores: IShopPlanStore[];
  alternatives: IShopPlanStore[];
  total: number;
  savings?: number;
  locale: string;
  /** a stop's "Closest store" switch, by its chain */
  closestOf?: (chainId: string) => IStopClosest | undefined;
}
export function ShoppingRoute({ start, stores, alternatives, total, savings, locale, closestOf }: Props) {
  const [open, setOpen] = useState(false);
  const { isShown, toggle } = useShownByDefault(SHOP_ROUTE_HIDDEN_STORAGE_KEY);
  const t = useTranslations('Route');
  const today = useTranslations('Today');
  const pins = stores.filter(pinned);
  const missing = stores.filter((s) => !pinned(s));
  const nearby = alternatives.filter(pinned).filter((s) => !pins.some((p) => p.storeId === s.storeId));
  const input =
    pins.length && (start || pins.length > 1)
      ? { start, stops: pins.map(({ lat, lng }) => ({ lat, lng })) }
      : undefined;
  const query = useShopRouteQuery(input);
  const route = query.data?.route;
  const ordered = route ? route.order.map((i) => pins[i]) : pins;
  const url = directions(ordered);
  // the map fits itself once, so another trip gets a new one
  const mapKey = [start?.lat, start?.lng, ...ordered.map((s) => s.storeId)].join('|');
  const info = route
    ? t(start ? 'drive' : 'between', { km: route.distanceKm, min: route.durationMin })
    : query.isFetching
      ? t('loading')
      : input
        ? t('fallback')
        : null;
  const note = missing.length ? t('missing', { names: missing.map((s) => s.name).join(', ') }) : null;
  const saved = savings && savings > 0 ? t('saved', { amount: formatDenars(savings, locale) }) : null;
  return (
    <>
      {url ? (
        <View className="gap-2">
          {isShown ? (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={t('map')}
              onPress={() => setOpen(true)}
              className="h-56 overflow-hidden rounded-card border border-line active:opacity-80"
            >
              {/* still, so a thumb on it scrolls the page; a tap opens the full map */}
              <View pointerEvents="none" className="flex-1">
                <RouteMap key={mapKey} still start={start} stops={ordered} path={route?.path} nearby={nearby} />
              </View>
            </Pressable>
          ) : null}
          <Pressable
            accessibilityRole="button"
            accessibilityState={{ expanded: isShown }}
            hitSlop={8}
            onPress={toggle}
            className="self-start py-1"
          >
            <Text className="text-sm text-slate underline">{t(isShown ? 'hideRoute' : 'showRoute')}</Text>
          </Pressable>
        </View>
      ) : null}
      {info && <Text className="font-semibold text-foreground">{info}</Text>}
      {saved && <Text className="font-medium text-teal">{saved}</Text>}
      {note && <Text className="text-sm text-slate">{note}</Text>}
      {open && url && (
        <Modal visible onRequestClose={() => setOpen(false)} animationType="slide">
          <SafeAreaProvider>
            <SafeAreaView className="flex-1 bg-background">
              <View className="flex-row items-center justify-between px-4 py-3">
                <Text className="text-lg font-semibold text-foreground">{t('map')}</Text>
                <Pressable accessibilityRole="button" hitSlop={10} onPress={() => setOpen(false)}>
                  <Text className="font-medium text-teal">{t('close')}</Text>
                </Pressable>
              </View>
              <RouteMap start={start} stops={ordered} path={route?.path} nearby={nearby} />
              <View className="gap-2 px-4 py-3" style={{ maxHeight: '48%' }}>
                <ScrollView contentContainerClassName="gap-2" style={{ flexShrink: 1 }}>
                  <View className="flex-row flex-wrap justify-between">
                    <Text className="font-semibold text-foreground">{info ?? ordered[0].chain.name}</Text>
                    <Text className="font-semibold text-foreground">{formatDenars(total, locale)}</Text>
                  </View>
                  {saved && <Text className="text-sm text-teal">{saved}</Text>}
                  {note && <Text className="text-sm text-slate">{note}</Text>}
                  {ordered.map((s, i) => (
                    <View key={s.storeId} className="flex-row items-center gap-3">
                      <View className="h-7 w-7 items-center justify-center rounded-full bg-teal">
                        <Text className="font-bold text-surface">{i + 1}</Text>
                      </View>
                      <View className="flex-1">
                        <Text className="font-medium text-foreground">{s.name}</Text>
                        <Text className="text-xs text-slate">{s.address ?? s.town}</Text>
                      </View>
                      <Text className="text-sm text-foreground">{formatDenars(s.subtotal, locale)}</Text>
                    </View>
                  ))}
                  {start && (
                    <View className="flex-row items-center gap-2">
                      <View className="h-4 w-4 rounded-full border-2 border-teal-soft bg-foreground" />
                      <Text className="text-xs text-slate">{t('you')}</Text>
                    </View>
                  )}
                  {nearby.length > 0 && (
                    <Text className="text-xs text-slate">
                      ● {t('others')} · {nearby.map((s) => s.chain.name).join(', ')}
                    </Text>
                  )}
                </ScrollView>
                <ActionButton
                  label={t('navigate')}
                  disabled={query.isFetching}
                  onPress={() => void Linking.openURL(url).catch(() => Alert.alert(today('mapError')))}
                />
              </View>
            </SafeAreaView>
          </SafeAreaProvider>
        </Modal>
      )}
      {[...ordered, ...missing].map((store, i) => (
        <PlanStopCard
          key={store.storeId}
          store={store}
          stop={stores.length > 1 ? i + 1 : undefined}
          closest={closestOf?.(store.chain.id)}
        />
      ))}
    </>
  );
}
