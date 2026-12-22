import { router } from 'expo-router';
import { FlatList, Pressable, Text, View } from 'react-native';
import { useTranslations } from 'use-intl';

import { useDealsInfiniteQuery } from '@/api/queries/landing/landing.queries';
import { DealTileCard } from '@/components/cards/deal-tile-card/deal-tile-card.component';
import { TileSkeleton } from '@/components/indicators/tile-skeleton/tile-skeleton.component';

const HOME_DEALS_COUNT = 12;

// Home's "Today's promotions": a sideways row of the first deals and
// "See all"; renders nothing when there are none or they fail to load
export const DealsCarousel = () => {
  const t = useTranslations('Home');
  const dealsQuery = useDealsInfiniteQuery(undefined, HOME_DEALS_COUNT);

  const deals = dealsQuery.data?.pages[0]?.items ?? [];

  if (dealsQuery.isLoading) return <TileSkeleton />;
  if (deals.length === 0) return null;

  return (
    <View className="-mx-5 gap-3">
      <View className="flex-row items-baseline justify-between px-5">
        <Text accessibilityRole="header" className="text-xl font-semibold text-foreground">
          {t('dealsTitle')}
        </Text>
        <Pressable accessibilityRole="link" onPress={() => router.push('/deals')} hitSlop={8}>
          <Text className="text-sm font-medium text-teal">{t('seeAll')}</Text>
        </Pressable>
      </View>
      <FlatList
        data={deals}
        keyExtractor={(deal) => deal.goldProductId}
        renderItem={({ item }) => <DealTileCard deal={item} />}
        horizontal
        showsHorizontalScrollIndicator={false}
        className="-mt-3"
        contentContainerClassName="gap-3 px-5"
      />
    </View>
  );
};
