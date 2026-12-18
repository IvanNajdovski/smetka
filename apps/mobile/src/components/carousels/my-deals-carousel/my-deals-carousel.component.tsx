import { router } from 'expo-router';
import { useMemo } from 'react';
import { FlatList, Pressable, Text, View } from 'react-native';
import { useTranslations } from 'use-intl';

import { useReceiptsInfiniteQuery } from '@/api/queries/receipts/receipts.queries';
import { useWatchlistPromotionsQuery } from '@/api/queries/watchlist/watchlist.queries';
import { DealTileCard } from '@/components/cards/deal-tile-card/deal-tile-card.component';
import { pickMyDeals } from '@/utils/helpers/home.helpers';

import { MY_DEALS_COUNT } from './my-deals-carousel.constants';

// Home's "Deals on my products": promotions today on products the user
// bought or follows, at the chains their receipts come from (the latest
// page of receipts). Renders nothing when there are none.
export const MyDealsCarousel = ({ withReceipts = true }: { withReceipts?: boolean }) => {
  const t = useTranslations('Home');
  const receiptsQuery = useReceiptsInfiniteQuery(withReceipts);
  const promotionsQuery = useWatchlistPromotionsQuery(true);

  const deals = useMemo(() => {
    const chainNames = new Set(
      (receiptsQuery.data?.pages[0]?.items ?? [])
        .map((receipt) => receipt.chainName)
        .filter((n): n is string => Boolean(n)),
    );
    const products = promotionsQuery.data?.items ?? [];
    if (!withReceipts) for (const p of products) for (const offer of p.offers) chainNames.add(offer.chain.name);
    return pickMyDeals(products, chainNames, MY_DEALS_COUNT);
  }, [receiptsQuery.data, promotionsQuery.data, withReceipts]);

  if (deals.length === 0) return null;

  return (
    <View className="-mx-5 gap-3">
      <View className="flex-row items-baseline justify-between px-5">
        <Text accessibilityRole="header" className="text-xl font-semibold text-foreground">
          {t('myDealsTitle')}
        </Text>
        <Pressable accessibilityRole="link" onPress={() => router.push('/followed')} hitSlop={8}>
          <Text className="text-sm font-medium text-teal">{t('myProducts')}</Text>
        </Pressable>
      </View>
      <FlatList
        data={deals}
        keyExtractor={(deal) => deal.goldProductId}
        renderItem={({ item }) => <DealTileCard deal={item} />}
        horizontal
        showsHorizontalScrollIndicator={false}
        contentContainerClassName="gap-3 px-5"
      />
    </View>
  );
};
