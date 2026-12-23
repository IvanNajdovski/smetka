import { router } from 'expo-router';
import { useState } from 'react';
import { Pressable, Text, View } from 'react-native';
import { useTranslations } from 'use-intl';

import { ConfirmButton } from '@/components/buttons/confirm-button/confirm-button.component';
import { ListLineCard } from '@/components/cards/list-line-card/list-line-card.component';
import { ScrollRow } from '@/components/carousels/scroll-row/scroll-row.component';
import { ShopRecommendationCard } from '@/components/cards/shop-recommendation-card/shop-recommendation-card.component';
import { ShopProductSearch } from '@/components/lists/shop-product-search/shop-product-search.component';
import { useLocale } from '@/context/locale/useLocale.hook';
import { localName } from '@/utils/helpers/locale-name.helpers';

import type { IShopProductsStepProps } from './shop-products-step.types';

// Shopping's first step (apps/web's shop-products-step): what to buy. Signed
// in, the lists to shop from (any number; a product on two of them once,
// quantities added up); signed out, the phone's favourites. Products can be
// added by search, and one taken off goes to "Left out" (its list keeps it)
// to put back. At the end, the trip we'd suggest.
export const ShopProductsStep = ({
  session,
  shop,
  priceOf,
  isPriced,
  favourites,
  onOptions,
  onPick,
  onSaveAsList,
}: IShopProductsStepProps) => {
  const t = useTranslations('Shop');
  const { locale } = useLocale();
  const [isAdding, setIsAdding] = useState(false);
  const [isLeftOutOpen, setIsLeftOutOpen] = useState(false);
  const [isListsFailed, setIsListsFailed] = useState(false);

  const isTrip = session.mode === 'trip';
  const newFavourites = favourites.filter((f) => !session.has(f.id));
  const actions = { setQty: session.setQty, toggleChecked: session.toggleChecked, remove: session.remove };

  const toggleSource = async (id: string) => {
    setIsListsFailed(false);
    setIsListsFailed(!(await session.toggleSource(id)));
  };

  return (
    <View className="gap-4">
      {session.mode !== 'guest' ? (
        <View className="gap-2">
          <View className="flex-row items-center justify-between">
            <Text className="font-semibold text-foreground">{t('shopFrom')}</Text>
            {isTrip ? (
              <ConfirmButton
                label={t('startOver')}
                confirmLabel={t('startOverConfirm')}
                onConfirm={() => void session.startOver()}
              />
            ) : null}
          </View>
          {session.sources.length === 0 ? (
            <Pressable accessibilityRole="link" onPress={() => router.navigate('/list')}>
              <Text className="text-sm text-slate">{t('noLists')}</Text>
            </Pressable>
          ) : (
            <ScrollRow label={t('shopFrom')}>
              {session.sources.map((source) => (
                <Pressable
                  key={source.id}
                  accessibilityRole="checkbox"
                  accessibilityState={{ checked: source.isPicked, disabled: session.isBusy }}
                  disabled={session.isBusy}
                  onPress={() => void toggleSource(source.id)}
                  className={`max-w-64 flex-row items-center gap-1.5 rounded-chip border px-3 py-2 ${
                    source.isPicked ? 'border-teal bg-teal-soft' : 'border-line bg-surface'
                  }`}
                >
                  <Text numberOfLines={1} className={`shrink text-sm font-medium ${source.isPicked ? 'text-teal' : 'text-foreground'}`}>
                    {source.isPicked ? '✓ ' : ''}
                    {source.name}
                  </Text>
                  <Text className="text-xs text-slate">{source.count}</Text>
                </Pressable>
              ))}
            </ScrollRow>
          )}
          {isListsFailed ? (
            <Text accessibilityRole="alert" className="text-sm text-danger">
              {t('listsFailed')}
            </Text>
          ) : null}
        </View>
      ) : null}

      {isAdding ? (
        <ShopProductSearch
          has={session.has}
          onToggle={(product) => (session.has(product.id) ? session.remove(product.id) : session.add(product))}
          onDone={() => setIsAdding(false)}
        />
      ) : (
        <View className="flex-row gap-2">
          <Pressable
            accessibilityRole="button"
            onPress={() => setIsAdding(true)}
            className="min-h-12 flex-1 items-center justify-center rounded-card border border-dashed border-teal bg-teal-soft px-3"
          >
            <Text className="font-medium text-teal">＋ {t('addProducts')}</Text>
          </Pressable>
          {session.mode === 'guest' && newFavourites.length > 0 ? (
            <Pressable
              accessibilityRole="button"
              onPress={() => newFavourites.forEach(session.add)}
              className="min-h-12 flex-1 items-center justify-center rounded-card border border-line bg-surface px-3"
            >
              <Text className="text-center font-medium text-foreground">
                ♥ {t('addFavourites', { count: newFavourites.length })}
              </Text>
            </Pressable>
          ) : null}
        </View>
      )}

      {session.items.length === 0 ? (
        <View className="items-center gap-2 rounded-card border border-dashed border-line px-6 py-10">
          <Text className="font-medium text-foreground">{t('emptyTitle')}</Text>
          <Text className="text-center text-sm text-slate">
            {t(session.mode === 'guest' ? 'emptyGuest' : 'emptySignedIn')}
          </Text>
        </View>
      ) : (
        <View className="rounded-card border border-line bg-surface px-3">
          <View className="flex-row items-center justify-between border-b border-line py-2.5">
            <Text className="font-semibold text-foreground">{t('itemsTitle', { count: session.items.length })}</Text>
            {onSaveAsList ? (
              <Pressable accessibilityRole="button" hitSlop={8} onPress={onSaveAsList}>
                <Text className="text-sm font-medium text-teal">{t('saveAsList')}</Text>
              </Pressable>
            ) : null}
          </View>
          {session.items.map((item) => (
            <ListLineCard
              key={item.id}
              item={item}
              price={priceOf(item.id)}
              isUnpriced={isPriced && priceOf(item.id) === undefined}
              actions={actions}
              isTickHidden
            />
          ))}
        </View>
      )}

      {session.removed.length > 0 ? (
        <View className="rounded-card border border-line bg-surface">
          <Pressable
            accessibilityRole="button"
            accessibilityState={{ expanded: isLeftOutOpen }}
            onPress={() => setIsLeftOutOpen((open) => !open)}
            className="min-h-12 flex-row items-center justify-between px-3"
          >
            <Text className="font-medium text-ink-2">{t('leftOut', { count: session.removed.length })}</Text>
            <Text className="text-slate">{isLeftOutOpen ? '▴' : '▾'}</Text>
          </Pressable>
          {isLeftOutOpen
            ? session.removed.map((item) => (
                <View key={item.id} className="flex-row items-center gap-3 border-t border-line px-3 py-2">
                  <Text numberOfLines={1} className="flex-1 text-sm text-slate line-through">
                    {localName(locale, { mk: item.name, en: item.nameEn })}
                  </Text>
                  <Pressable accessibilityRole="button" hitSlop={8} onPress={() => session.restore(item.id)}>
                    <Text className="text-sm font-medium text-teal">↶ {t('putBack')}</Text>
                  </Pressable>
                </View>
              ))
            : null}
        </View>
      ) : null}

      {session.items.length > 0 ? (
        <ShopRecommendationCard
          shop={shop}
          budget={session.budget}
          total={session.items.length}
          onOptions={onOptions}
          onPick={onPick}
        />
      ) : null}
    </View>
  );
};
