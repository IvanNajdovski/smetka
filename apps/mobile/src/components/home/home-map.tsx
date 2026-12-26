import { storeOpenNow } from '@smetka/api-client';
import { router } from 'expo-router';
import { useState } from 'react';
import { Alert, FlatList, Linking, Modal, Pressable, Text, View } from 'react-native';
import { SafeAreaProvider, SafeAreaView } from 'react-native-safe-area-context';
import { useTranslations } from 'use-intl';

import { ActionButton } from '@/components/buttons/action-button/action-button.component';
import { FilterChips } from '@/components/inputs/filter-chips/filter-chips.component';
import { RouteMap } from '@/components/maps/route-map.component';
import { directions, type Point } from '@/components/maps/route.helpers';

import type { HomeStore } from './home-place';

/** the nearest stores are numbered; the rest are dots */
const NUMBERED = 10;
/** the map opens on the shopper, wide enough for this many of the nearest stores */
const IN_VIEW = 5;

interface Props {
  /** nearest first */
  stores: HomeStore[];
  start?: Point;
  /** the market it opens on; left out: all of them */
  chainId?: string;
  onClose: () => void;
}
// Home's map, full screen: the stores nearby, all of them or one market's;
// gray ones are closed now
export function HomeMap({ stores, start, chainId: openedOn, onClose }: Props) {
  const t = useTranslations();
  const [chainId, setChainId] = useState(openedOn);
  const chains = [...new Map(stores.map(({ chain }) => [chain.id, chain])).values()];
  const to = useTranslations('OpenDay');
  const now = new Date();
  const shown = (chainId ? stores.filter(({ chain }) => chain.id === chainId) : stores).map((store) => {
    const open = storeOpenNow(store, now);
    return { ...store, open, isClosed: open.isClosed };
  });
  const launch = (store: HomeStore) => {
    const url = directions([store]);
    if (url) void Linking.openURL(url).catch(() => Alert.alert(t('Today.mapError')));
  };
  return (
    <Modal visible onRequestClose={onClose} animationType="slide">
      <SafeAreaProvider>
        <SafeAreaView className="flex-1 bg-background">
          <View className="flex-row items-center justify-between px-5 py-4">
            <Text accessibilityRole="header" className="text-lg font-semibold text-foreground">
              {t('Dashboard.nearby')}
            </Text>
            <Pressable accessibilityRole="button" hitSlop={10} onPress={onClose}>
              <Text className="text-teal">{t('Common.close')}</Text>
            </Pressable>
          </View>
          <View className="pb-3">
            <FilterChips
              label={t('Browse.chains')}
              options={[{ label: t('Search.all') }, ...chains.map(({ id, name }) => ({ value: id, label: name }))]}
              value={chainId}
              onChange={setChainId}
            />
          </View>
          <RouteMap
            // it fits itself once: another market, or the shopper moved, is a new map
            key={[chainId ?? 'all', start?.lat, start?.lng].join('|')}
            stops={shown.slice(0, NUMBERED)}
            nearby={shown.slice(NUMBERED)}
            start={start}
            aroundStart={IN_VIEW}
            connect={false}
          />
          <FlatList
            key={`list-${chainId ?? 'all'}`}
            data={shown}
            keyExtractor={({ id }) => id}
            style={{ maxHeight: '40%' }}
            contentContainerClassName="px-5"
            renderItem={({ item, index }) => (
              <Pressable
                accessibilityRole="link"
                onPress={() => launch(item)}
                className="flex-row items-center gap-3 border-b border-line py-3 active:opacity-70"
              >
                <View className="w-7 items-center">
                  {index < NUMBERED ? (
                    <View
                      className={`h-7 w-7 items-center justify-center rounded-full ${item.isClosed ? 'bg-slate' : 'bg-teal'}`}
                    >
                      <Text className="font-bold text-surface">{index + 1}</Text>
                    </View>
                  ) : (
                    <View className={`h-3 w-3 rounded-full ${item.isClosed ? 'bg-slate' : 'bg-teal'}`} />
                  )}
                </View>
                <View className="flex-1">
                  <Text className="font-medium text-foreground">{item.name}</Text>
                  <Text className="text-xs text-slate">
                    {[
                      item.chain.name,
                      item.address || item.city,
                      start && t('Dashboard.km', { km: Math.round(item.distance * 10) / 10 }),
                    ]
                      .filter(Boolean)
                      .join(' · ')}
                  </Text>
                  {item.open.key ? (
                    <Text className={`text-xs font-medium ${item.isClosed ? 'text-slate' : 'text-teal'}`}>
                      {to(item.open.key, { time: item.open.time ?? '', weekday: String(item.open.weekday ?? '') })}
                    </Text>
                  ) : null}
                </View>
                <Text className="text-sm text-teal">{t('Today.directions')} ↗</Text>
              </Pressable>
            )}
          />
          <View className="p-4">
            <ActionButton
              label={t('Dashboard.pick')}
              variant="secondary"
              onPress={() => {
                onClose();
                router.push('/town');
              }}
            />
          </View>
        </SafeAreaView>
      </SafeAreaProvider>
    </Modal>
  );
}
