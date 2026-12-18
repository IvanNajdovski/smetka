import { ProductActions } from '@/components/buttons/product-actions/product-actions.component';
import type { ITopProductSpending } from '@smetka/shared-types';
import { useShoppingList } from '@/context/shopping-list/useShoppingList.hook';
import { restockInterval } from '@/utils/helpers/shopping.helpers';
import { Image } from 'expo-image';
import { router, useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import { Pressable, ScrollView, Text, View } from 'react-native';
import { useTranslations } from 'use-intl';

import {
  useChainDirectoryQuery,
  useDealsInfiniteQuery,
  useHighlightsQuery,
} from '@/api/queries/landing/landing.queries';
import { ListButton } from '@/components/buttons/list-button/list-button.component';
import { ChainLogo } from '@/components/indicators/chain-logo/chain-logo.component';
import { useLocale } from '@/context/locale/useLocale.hook';
import { formatDenars } from '@/utils/helpers/format.helpers';
import { localName } from '@/utils/helpers/locale-name.helpers';
import { StorageServices } from '@/utils/services/storage.services';

const FAVOURITES = 'discovery.chains';
export const ChainRail = ({ edit = false, local = [] }: { edit?: boolean; local?: string[] }) => {
  const t = useTranslations();
  const { data } = useChainDirectoryQuery();
  const [favourites, setFavourites] = useState<string[]>([]);
  useFocusEffect(
    useCallback(() => {
      let active = true;
      void StorageServices.get<string[]>(FAVOURITES).then((ids) => {
        if (active && Array.isArray(ids)) setFavourites(ids);
      });
      return () => {
        active = false;
      };
    }, []),
  );
  const chains = (data?.chains ?? [])
    .map((row) => row.chain)
    .filter((chain) => !local.length || local.includes(chain.id))
    .sort(
      (a, b) =>
        Number(favourites.includes(b.id)) - Number(favourites.includes(a.id)) ||
        local.indexOf(a.id) - local.indexOf(b.id),
    );
  if (!chains.length) return null;
  return (
    <View className="gap-3">
      <View className="flex-row items-center justify-between">
        <Text className="flex-1 text-xl font-semibold text-foreground">
          {t(edit ? 'Today.favourites' : local.length ? 'Dashboard.nearby' : 'Browse.chains')}
        </Text>
        <Pressable accessibilityRole="link" hitSlop={8} onPress={() => router.push('/chains')}>
          <Text className="text-sm font-medium text-teal">{t('Home.seeAll')}</Text>
        </Pressable>
      </View>
      {edit ? <Text className="text-sm text-slate">{t('Today.pin')}</Text> : null}
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        className="-mx-5"
        contentContainerClassName="gap-2 px-5"
      >
        {chains.map((chain) => {
          const pinned = favourites.includes(chain.id);
          return (
            <Pressable
              key={chain.id}
              accessibilityRole={edit ? 'checkbox' : 'link'}
              accessibilityLabel={chain.name}
              accessibilityState={edit ? { checked: pinned } : undefined}
              onPress={() => {
                if (!edit) {
                  router.push({ pathname: '/chains/[slug]', params: { slug: chain.slug } });
                  return;
                }
                const next = pinned ? favourites.filter((id) => id !== chain.id) : [...favourites, chain.id];
                setFavourites(next);
                void StorageServices.set(FAVOURITES, next);
              }}
              className={`w-28 items-center gap-2 rounded-[14px] border py-3 ${pinned ? 'border-teal bg-teal-soft' : 'border-line bg-surface'}`}
            >
              <ChainLogo chain={chain} size={32} />
              <Text numberOfLines={1} className="px-1 text-xs font-medium text-foreground">
                {pinned ? '★ ' : ''}
                {chain.name}
              </Text>
            </Pressable>
          );
        })}
      </ScrollView>
    </View>
  );
};

export const DealSpotlight = () => {
  const t = useTranslations();
  const { locale } = useLocale();
  const { data } = useDealsInfiniteQuery(undefined, 12);
  const deal = data?.pages[0]?.items
    .filter((d) => d.regularPrice && d.regularPrice > d.price && d.discountPct)
    .sort((a, b) => (b.discountPct ?? 0) - (a.discountPct ?? 0))[0];
  if (!deal) return null;
  const name = localName(locale, { mk: deal.name, en: deal.nameEn });
  return (
    <View className="overflow-hidden rounded-2xl bg-ink">
      <Pressable
        accessibilityRole="link"
        onPress={() => router.push({ pathname: '/products/[id]', params: { id: deal.goldProductId } })}
        className="flex-row items-center gap-3 p-5"
      >
        <View className="flex-1 gap-2">
          <Text className="text-xs font-semibold uppercase tracking-widest text-paper">{t('Today.spotlight')}</Text>
          <Text numberOfLines={3} className="text-xl font-semibold text-paper">
            {name}
          </Text>
          <Text className="text-3xl font-semibold text-paper">{formatDenars(deal.price, locale)}</Text>
          <Text className="text-base text-paper line-through">{formatDenars(deal.regularPrice!, locale)}</Text>
        </View>
        <View className="h-36 w-32 items-center justify-center rounded-2xl bg-photo p-3">
          {deal.imageUrl ? (
            <Image source={{ uri: deal.imageUrl }} style={{ width: '100%', height: '100%' }} contentFit="contain" />
          ) : (
            <ChainLogo chain={deal.chain} size={42} />
          )}
          <View className="absolute -right-2 -top-2 rotate-6 rounded-full bg-amber px-3 py-2">
            <Text className="text-lg font-bold text-ink">−{deal.discountPct}%</Text>
          </View>
        </View>
      </Pressable>
      <View className="flex-row items-center gap-3 bg-teal-soft px-5 py-3">
        <ChainLogo chain={deal.chain} size={22} />
        <Text numberOfLines={1} className="flex-1 font-medium text-foreground">
          {deal.chain.name}
        </Text>
        <ProductActions details={deal} goldProductId={deal.goldProductId} name={name} />
        <ListButton
          product={{ id: deal.goldProductId, name: deal.name, nameEn: deal.nameEn, imageUrl: deal.imageUrl }}
        />
      </View>
    </View>
  );
};

export const Restock = ({ products }: { products: ITopProductSpending[] }) => {
  const { items } = useShoppingList();
  const t = useTranslations('Today');
  const due = products
    .flatMap((p) => {
      const days = restockInterval(p.purchaseDays);
      return days && p.goldProductId && !items.some((item) => item.id === p.goldProductId)
        ? [{ id: p.goldProductId, name: p.name, days }]
        : [];
    })
    .slice(0, 4);
  if (!due.length) return null;
  return (
    <View className="gap-2 rounded-2xl bg-surface p-4">
      <Text className="text-xl font-semibold text-foreground">{t('restock')}</Text>
      {due.map((product) => (
        <View key={product.id} className="flex-row items-center gap-3 border-t border-line pt-2">
          <View className="flex-1 gap-1">
            <Text className="text-base font-medium text-foreground">{product.name}</Text>
            <Text className="text-sm text-slate">{t('interval', { days: product.days })}</Text>
          </View>
          <ProductActions details={product} goldProductId={product.id} name={product.name} />
          <ListButton product={{ id: product.id, name: product.name }} />
        </View>
      ))}
    </View>
  );
};

export const PriceMoves = () => {
  const { data } = useHighlightsQuery();
  const t = useTranslations('Today');
  const changes = (data?.slides ?? [])
    .flatMap((s) => (s.priceMoves?.down ? [{ chain: s.chain, ...s.priceMoves }] : []))
    .sort((a, b) => b.down - a.down)
    .slice(0, 4);
  if (!changes.length) return null;
  return (
    <View className="gap-3">
      <Text className="text-xl font-semibold text-foreground">{t('moves')}</Text>
      {changes.map((row) => (
        <Pressable
          accessibilityRole="link"
          key={row.chain.id}
          onPress={() => router.push({ pathname: '/chains/[slug]', params: { slug: row.chain.slug } })}
          className="flex-row items-center gap-3 rounded-xl bg-surface p-3"
        >
          <ChainLogo chain={row.chain} size={28} />
          <View className="flex-1">
            <Text className="font-semibold text-foreground">{row.chain.name}</Text>
            <Text className="text-xs text-slate">
              {row.since} – {row.day}
            </Text>
          </View>
          <Text className="text-lg font-semibold text-teal">↓ {row.down}</Text>
          <Text className="text-base text-slate">↑ {row.up}</Text>
        </Pressable>
      ))}
    </View>
  );
};
