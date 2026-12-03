import { useState } from 'react';
import { Text, View } from 'react-native';
import { useTranslations } from 'use-intl';

import { FilterChips } from '@/components/inputs/filter-chips/filter-chips.component';

import type { IChainStoreListProps } from './chain-store-list.types';

// A chain's stores, narrowed by town chips (the biggest town first picked
// when there are many, so the list stays short)
export const ChainStoreList = ({ chainName, stores, cities }: IChainStoreListProps) => {
  const t = useTranslations('ChainPage');

  const [city, setCity] = useState<string | undefined>(stores.length > 20 ? cities[0]?.city : undefined);

  const shown = city ? stores.filter((store) => store.city === city) : stores;

  return (
    <View className="gap-2">
      {cities.length > 1 ? (
        <FilterChips
          label={t('storesTitle')}
          value={city}
          onChange={setCity}
          options={[{ label: t('all') }, ...cities.map((c) => ({ value: c.city, label: `${c.city} (${c.count})` }))]}
        />
      ) : null}
      <View accessibilityLabel={chainName} className="px-5">
        {shown.map((store) => (
          <View key={store.id} className="gap-0.5 border-b border-line py-2.5">
            <Text className="text-sm text-foreground">{store.name}</Text>
            {store.address || store.city ? (
              <Text className="text-xs text-slate">{[store.address, store.city].filter(Boolean).join(', ')}</Text>
            ) : null}
            {store.approximate ? <Text className="text-xs text-slate">{t('approximate')}</Text> : null}
          </View>
        ))}
      </View>
    </View>
  );
};
