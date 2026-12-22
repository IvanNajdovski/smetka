import { router } from 'expo-router';
import { FlatList, View } from 'react-native';
import { useTranslations } from 'use-intl';

import { useDealsInfiniteQuery } from '@/api/queries/landing/landing.queries';
import { DealTileCard } from '@/components/cards/deal-tile-card/deal-tile-card.component';
import { SectionHeader } from '@/components/layouts/section-header/section-header.component';
import { TileSkeleton } from '@/components/indicators/tile-skeleton/tile-skeleton.component';

const HOME_DEALS_COUNT = 12;

// Home's "Today's promotions": a sideways row of the first deals and
// "View all"; renders nothing when there are none or they fail to load
export const DealsCarousel = () => {
  const t = useTranslations('Home');
  const dealsQuery = useDealsInfiniteQuery(undefined, HOME_DEALS_COUNT);

  const deals = dealsQuery.data?.pages[0]?.items ?? [];

  if (dealsQuery.isLoading) return <TileSkeleton />;
  if (deals.length === 0) return null;

  return (
    <View className="-mx-5 gap-3">
      <View className="px-5">
        <SectionHeader title={t('dealsTitle')} action={{ label: t('seeAll'), onPress: () => router.push('/deals') }} />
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
