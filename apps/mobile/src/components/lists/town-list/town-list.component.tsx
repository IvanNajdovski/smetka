import { ActivityIndicator, FlatList, Pressable, Text, View } from 'react-native';
import { useTranslations } from 'use-intl';

import { useShopTownsQuery } from '@/api/queries/shop/shop.queries';
import { ActionButton } from '@/components/buttons/action-button/action-button.component';
import { FormBanner } from '@/components/inputs/form-banner/form-banner.component';

import type { ITownListProps } from './town-list.types';

// "Your location"'s town tab: the towns with stores, one tap picks
export const TownList = ({ town, onPick, disabled = false }: ITownListProps) => {
  const t = useTranslations();
  const towns = useShopTownsQuery(true);

  return (
    <FlatList
      data={towns.data ?? []}
      keyExtractor={(item) => item.town}
      contentContainerClassName="flex-grow px-5 pb-6"
      renderItem={({ item }) => (
        <Pressable
          accessibilityRole="radio"
          accessibilityState={{ checked: item.town === town, disabled }}
          disabled={disabled}
          onPress={() => onPick(item.town)}
          className="flex-row items-center justify-between border-b border-line py-3 active:bg-surface"
        >
          <Text className={`text-base ${item.town === town ? 'font-semibold text-teal' : 'text-foreground'}`}>
            {item.town === town ? '✓ ' : ''}
            {item.town}
          </Text>
          <Text className="text-sm text-slate">{t('Plan.storesInTown', { count: item.stores })}</Text>
        </Pressable>
      )}
      ListEmptyComponent={
        towns.isError ? (
          <View className="gap-3">
            <FormBanner tone="error">{t('YourLocation.townsError')}</FormBanner>
            <ActionButton variant="secondary" label={t('Search.retry')} onPress={() => void towns.refetch()} />
          </View>
        ) : towns.isLoading ? (
          <ActivityIndicator className="py-6 text-teal" />
        ) : (
          <Text className="py-6 text-base text-slate">{t('YourLocation.townsNone')}</Text>
        )
      }
    />
  );
};
