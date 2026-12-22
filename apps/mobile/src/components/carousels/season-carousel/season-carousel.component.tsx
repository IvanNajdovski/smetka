import { FlatList, View } from 'react-native';
import { useTranslations } from 'use-intl';

import { useCollectionsQuery } from '@/api/queries/landing/landing.queries';
import { CollectionTileCard } from '@/components/cards/collection-tile-card/collection-tile-card.component';
import { SectionHeader } from '@/components/layouts/section-header/section-header.component';

// Home's and Search's "In season": the collections in season today that have products, in
// a sideways row (all of them, so there's no "View all"); renders nothing when
// there are none or they fail to load
export const SeasonCarousel = () => {
  const t = useTranslations('Collections');
  const collectionsQuery = useCollectionsQuery();

  const active = (collectionsQuery.data?.items ?? []).filter((c) => c.active && c.total > 0);

  if (active.length === 0) return null;

  return (
    <View className="-mx-5 gap-3">
      <View className="px-5">
        <SectionHeader title={t('inSeason')} />
      </View>
      <FlatList
        data={active}
        keyExtractor={(collection) => collection.slug}
        renderItem={({ item }) => <CollectionTileCard collection={item} />}
        horizontal
        showsHorizontalScrollIndicator={false}
        contentContainerClassName="gap-3 px-5"
      />
    </View>
  );
};
