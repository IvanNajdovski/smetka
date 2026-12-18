import { router } from 'expo-router';
import { Alert, Linking, Modal, Pressable, ScrollView, Text, View } from 'react-native';
import { SafeAreaProvider, SafeAreaView } from 'react-native-safe-area-context';
import { useTranslations } from 'use-intl';
import { useShopRouteQuery } from '@/api/queries/shop/shop.queries';
import { RouteMap } from '@/components/maps/route-map.component';
import { directions, type Point } from '@/components/maps/route.helpers';
import { ActionButton } from '@/components/buttons/action-button/action-button.component';

export type HomePin = Point & { name: string; address?: string };
interface Props {
  pins: HomePin[];
  start?: Point;
  trip: boolean;
  open: boolean;
  onOpen: () => void;
  onClose: () => void;
}
export function HomeMap({ pins, start, trip, open, onOpen, onClose }: Props) {
  const t = useTranslations();
  const query = useShopRouteQuery(
    trip && (start || pins.length > 1) ? { start, stops: pins.map(({ lat, lng }) => ({ lat, lng })) } : undefined,
  );
  const route = query.data?.route;
  const ordered = route ? route.order.map((i) => pins[i]) : pins;
  const summary = route
    ? t(start ? 'Route.drive' : 'Route.between', { min: route.durationMin, km: route.distanceKm })
    : trip && (start || pins.length > 1)
      ? t(query.isFetching ? 'Route.loading' : 'Route.fallback')
      : undefined;
  const title = t(trip ? 'Dashboard.route' : start ? 'Dashboard.nearby' : 'Browse.chains');
  const launch = (points: Point[]) => {
    const url = directions(points);
    if (url) void Linking.openURL(url).catch(() => Alert.alert(t('Today.mapError')));
  };
  const map = (
    <RouteMap
      key={ordered.map((p) => p.lat + ',' + p.lng).join(';')}
      stops={ordered}
      start={start}
      path={route?.path}
      connect={trip}
      nearby={[]}
    />
  );
  return (
    <>
      <Pressable accessibilityRole="button" onPress={onOpen} className="gap-3">
        <View className="flex-row items-center justify-between">
          <Text className="text-xl font-semibold text-foreground">{title}</Text>
          <Text className="font-medium text-teal">{t('Dashboard.map')} ↗</Text>
        </View>
        <View pointerEvents="none" className="h-48 overflow-hidden rounded-[16px] border border-line">
          <RouteMap
            key={ordered.map((p) => p.lat + ',' + p.lng).join(';')}
            stops={ordered}
            start={start}
            path={route?.path}
            connect={trip}
            preview
            nearby={[]}
          />
        </View>
        {summary && <Text className="text-sm font-semibold text-teal">{summary}</Text>}
      </Pressable>
      {open && (
        <Modal visible onRequestClose={onClose} animationType="slide">
          <SafeAreaProvider>
            <SafeAreaView className="flex-1 bg-background">
              <View className="flex-row items-center justify-between px-4 py-4">
                <Text className="text-lg font-semibold text-foreground">{title}</Text>
                <Pressable accessibilityRole="button" hitSlop={10} onPress={onClose}>
                  <Text className="text-teal">{t('Common.close')}</Text>
                </Pressable>
              </View>
              {map}
              {summary && <Text className="px-4 pt-2 font-semibold text-teal">{summary}</Text>}
              <ScrollView style={{ maxHeight: '35%' }} contentContainerClassName="px-4">
                {ordered.map((s, i) => (
                  <Pressable
                    key={i}
                    accessibilityRole="link"
                    onPress={() => launch([s])}
                    className="flex-row items-center gap-3 border-b border-line py-3"
                  >
                    <View className="h-7 w-7 items-center justify-center rounded-full bg-teal">
                      <Text className="font-bold text-surface">{i + 1}</Text>
                    </View>
                    <View className="flex-1">
                      <Text className="font-medium text-foreground">{s.name}</Text>
                      {s.address && <Text className="text-xs text-slate">{s.address}</Text>}
                    </View>
                    <Text className="text-sm text-teal">{t('Today.directions')} ↗</Text>
                  </Pressable>
                ))}
              </ScrollView>
              <View className="p-4">
                {trip ? (
                  <ActionButton
                    label={t('Route.navigate')}
                    disabled={query.isFetching}
                    onPress={() => launch(ordered)}
                  />
                ) : (
                  <ActionButton
                    label={t('Dashboard.pick')}
                    onPress={() => {
                      onClose();
                      router.push('/town');
                    }}
                  />
                )}
              </View>
            </SafeAreaView>
          </SafeAreaProvider>
        </Modal>
      )}
    </>
  );
}
