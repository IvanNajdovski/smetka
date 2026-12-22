import { router } from 'expo-router';
import { ActivityIndicator, FlatList, Text, useWindowDimensions, View } from 'react-native';
import { useTranslations } from 'use-intl';

import { ActionButton } from '@/components/buttons/action-button/action-button.component';
import { HomeListCard } from '@/components/cards/home-list-card/home-list-card.component';
import { AppIconEnum } from '@/components/icons/app-icon/app-icon.types';
import { AppIcon } from '@/components/icons/app-icon/app-icon.component';
import { FormBanner } from '@/components/inputs/form-banner/form-banner.component';
import { SectionHeader } from '@/components/layouts/section-header/section-header.component';
import { useAuth } from '@/context/auth/useAuth.hook';
import { useShoppingList } from '@/context/shopping-list/useShoppingList.hook';

const SCREEN_PADDING = 20;
/** how much of the next list shows, so it's clear there are more */
const NEXT_CARD_PEEK = 32;

// Home's lists side by side, the ones with products to buy; with none, the
// way to start one. They stay during a trip (Shopping asks before it
// replaces one). Lists that couldn't be loaded say so, with a way to retry.
export const HomeLists = () => {
  const { items, isHydrated, isSaved, isLoadFailed, retryLoad, lists, trip } = useShoppingList();
  const { isAuthenticated } = useAuth();
  const t = useTranslations('HomeLists');
  const list = useTranslations('List');
  const { width } = useWindowDimensions();

  if (!isHydrated) return null;
  if (isAuthenticated && !isSaved)
    return (
      <View className="gap-3">
        <SectionHeader title={t('title')} />
        {isLoadFailed ? (
          <>
            <FormBanner tone="error">{list('loadError')}</FormBanner>
            <ActionButton label={list('retry')} variant="secondary" onPress={retryLoad} />
          </>
        ) : (
          <ActivityIndicator className="py-8 text-teal" />
        )}
      </View>
    );

  const cards = (
    isSaved
      ? lists.filter((l) => !l.archived).map((l) => ({ id: l.id, name: l.name, items: l.items }))
      : [{ id: undefined, name: t('myList'), items }]
  )
    .map((l) => ({ ...l, items: l.items.filter((i) => !i.checked) }))
    .filter((l) => l.items.length > 0);

  if (cards.length === 0)
    return trip?.items.length ? null : (
      <View className="gap-3 rounded-card border border-line bg-surface p-4">
        <View className="flex-row items-center gap-3">
          <View className="flex-1 gap-1">
            <Text accessibilityRole="header" className="text-xl font-semibold tracking-tight text-foreground">
              {t('emptyTitle')}
            </Text>
            <Text className="text-base text-slate">{t('emptyText')}</Text>
          </View>
          <View className="h-14 w-14 items-center justify-center rounded-card bg-teal-soft">
            <AppIcon name={AppIconEnum.Cart} token="teal" size={28} />
          </View>
        </View>
        <ActionButton label={t('start')} onPress={() => router.navigate('/search')} />
      </View>
    );

  const cardWidth = width - SCREEN_PADDING * 2 - (cards.length > 1 ? NEXT_CARD_PEEK : 0);
  return (
    <View className="gap-3">
      <SectionHeader title={t('title')} action={{ label: t('open'), onPress: () => router.navigate('/list') }} />
      {/* only the cards near the screen are made: each asks for its own plan */}
      <FlatList
        horizontal
        data={cards}
        keyExtractor={(card) => card.id ?? 'phone'}
        renderItem={({ item }) => (
          <HomeListCard name={item.name} items={item.items} listId={item.id} width={cardWidth} />
        )}
        initialNumToRender={2}
        windowSize={3}
        snapToInterval={cardWidth + 12}
        decelerationRate="fast"
        showsHorizontalScrollIndicator={false}
        className="-mx-5"
        contentContainerClassName="gap-3 px-5"
      />
    </View>
  );
};
