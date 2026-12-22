import { FlatList, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useTranslations } from 'use-intl';

import { useChainDirectoryQuery } from '@/api/queries/landing/landing.queries';
import { ActionButton } from '@/components/buttons/action-button/action-button.component';
import { ChainRowCard } from '@/components/cards/chain-row-card/chain-row-card.component';
import { ScreenLoader } from '@/components/indicators/screen-loader/screen-loader.component';
import { FormBanner } from '@/components/inputs/form-banner/form-banner.component';

// Every chain and pharmacy, most stores first
const ChainsScreen = () => {
  const t = useTranslations('ChainDirectory');
  const ts = useTranslations('Search');
  const chainsQuery = useChainDirectoryQuery();

  if (chainsQuery.isLoading) return <ScreenLoader />;

  return (
    <SafeAreaView edges={['bottom']} className="flex-1 bg-background">
      <FlatList
        data={chainsQuery.data?.chains ?? []}
        keyExtractor={(item) => item.chain.id}
        renderItem={({ item }) => <ChainRowCard item={item} />}
        contentContainerClassName="flex-grow px-5 pb-6 pt-2"
        ListEmptyComponent={
          chainsQuery.isError ? (
            <View className="gap-3 py-4">
              <FormBanner tone="error">{t('unavailable')}</FormBanner>
              <ActionButton variant="secondary" label={ts('retry')} onPress={() => void chainsQuery.refetch()} />
            </View>
          ) : (
            <Text className="py-6 text-base text-slate">{t('unavailable')}</Text>
          )
        }
      />
    </SafeAreaView>
  );
};

export default ChainsScreen;
