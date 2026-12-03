import { router } from 'expo-router';
import { Pressable, Text, View } from 'react-native';
import { useTranslations } from 'use-intl';

import { ChainLogo } from '@/components/indicators/chain-logo/chain-logo.component';

import type { IChainRowCardProps } from './chain-row-card.types';

// One chain in the directory: logo, stores, products today and promotions
export const ChainRowCard = ({ item }: IChainRowCardProps) => {
  const t = useTranslations();

  const towns = new Set(item.stores.map((store) => store.city).filter(Boolean)).size;

  return (
    <Pressable
      accessibilityRole="link"
      onPress={() => router.push({ pathname: '/chains/[slug]', params: { slug: item.chain.slug } })}
      className="flex-row items-center gap-3 border-b border-line py-3 active:bg-surface"
    >
      <ChainLogo chain={item.chain} size={32} />
      <View className="flex-1 gap-0.5">
        <Text className="text-base font-medium text-foreground">{item.chain.name}</Text>
        <Text className="text-xs text-slate">
          {item.stores.length === 0
            ? t('ChainDirectory.noStores')
            : towns > 0
              ? t('ChainPage.storesInTowns', { count: item.stores.length, towns })
              : t('ChainPage.stores', { count: item.stores.length })}
        </Text>
        {item.productCount > 0 ? (
          <Text className="text-xs text-slate">
            {t('ChainDirectory.products', { count: item.productCount })}
            {item.promoCount > 0 ? ` · ${t('ChainDirectory.promos', { count: item.promoCount })}` : ''}
          </Text>
        ) : null}
      </View>
      <Text className="text-xl text-slate">›</Text>
    </Pressable>
  );
};
