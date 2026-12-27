import { openDayNote, shopOptions } from '@smetka/api-client';
import { useMemo } from 'react';
import { ActivityIndicator, Pressable, Text, View } from 'react-native';
import { useTranslations } from 'use-intl';

import { ActionButton } from '@/components/buttons/action-button/action-button.component';
import { ChainLogo } from '@/components/indicators/chain-logo/chain-logo.component';
import { alternativeChoice, alternativeText } from '@/components/lists/shop-plan-result/shop-plan-result.helpers';
import { PlaceButton } from '@/components/buttons/place-button/place-button.component';
import { useLocale } from '@/context/locale/useLocale.hook';
import { formatDenars } from '@/utils/helpers/format.helpers';

import { BudgetNote, ClosedNote, ReasonNote } from './shop-recommendation-card.helpers';
import type { IShopRecommendationCardProps } from './shop-recommendation-card.types';

// Shopping's first step ends here (apps/web's shop-recommendation-card): the
// trip we'd suggest (the one answer of "Where to shop"), its total against
// the budget, Start shopping and Other options. With no place saved yet, it
// asks for the location first (`buttons/place-button`).
export const ShopRecommendationCard = ({ shop, budget, total, onOptions, onPick }: IShopRecommendationCardProps) => {
  const t = useTranslations('Shop');
  const plan = useTranslations('Plan');
  const prefsT = useTranslations('ShopPrefs');
  const { locale } = useLocale();
  const trip = shop.recommended;
  const opts = useMemo(() => shopOptions(shop.result, shop.preference), [shop.result, shop.preference]);
  // the other way to shop, in one line (not when a preferred chain decided)
  const altText = shop.reason?.kind === 'preferred' ? undefined : alternativeText(opts, total, locale, plan);
  const altChoice = alternativeChoice(opts);

  return (
    <View className="gap-3 rounded-card border border-teal bg-surface p-4">
      <Text className="text-xs font-semibold uppercase text-slate">{t('recommendation')}</Text>
      {!shop.isLoaded ? (
        <ActivityIndicator className="py-4 text-teal" />
      ) : !shop.place ? (
        <>
          <Text className="text-sm text-slate">{t('needStart')}</Text>
          <PlaceButton
            onChange={(place) => shop.savePrefs({ place })}
            maxKm={shop.prefs.maxKm}
            onMaxKm={(maxKm) => shop.savePrefs({ maxKm })}
          />
        </>
      ) : shop.isLoading ? (
        <ActivityIndicator className="py-4 text-teal" />
      ) : shop.isError ? (
        <>
          <Text className="text-sm text-danger">{plan('loadError')}</Text>
          <ActionButton label={plan('tryAgain')} variant="secondary" onPress={shop.retry} />
        </>
      ) : trip && trip.stores.length > 0 ? (
        <>
          {trip.stores.map((store) => (
            <View key={store.storeId} className="flex-row items-center gap-2">
              <ChainLogo chain={store.chain} size={24} />
              <View className="flex-1">
                {/* the logo says which chain; only the store's own name adds to it */}
                {store.name !== store.chain.name ? (
                  <Text numberOfLines={1} className="text-base font-medium text-foreground">
                    {store.name}
                  </Text>
                ) : null}
                <ClosedNote note={openDayNote(store.openDay, new Date())} />
              </View>
              {trip.stores.length > 1 ? (
                <Text className="text-sm text-foreground">{formatDenars(store.subtotal, locale)}</Text>
              ) : null}
            </View>
          ))}
          <View className="flex-row items-end justify-between gap-3">
            <View>
              <Text className="text-2xl font-semibold text-foreground">{formatDenars(trip.total, locale)}</Text>
              <Text className="text-xs text-slate">{t('foundOf', { found: total - trip.missing.length, total })}</Text>
            </View>
            <BudgetNote total={trip.total} budget={budget} unpriced={trip.missing.length} />
          </View>
          <ReasonNote reason={shop.reason} />
          {altText && altChoice ? (
            <Pressable
              accessibilityRole="button"
              hitSlop={6}
              onPress={() => {
                onPick(altChoice);
                onOptions();
              }}
            >
              <Text className="border-t border-line pt-2 text-sm text-ink-2">{altText} →</Text>
            </Pressable>
          ) : null}
          <ActionButton label={t('otherOptions')} variant="secondary" onPress={onOptions} />
        </>
      ) : (
        <>
          <Text className="text-sm text-slate">{t('noRecommendation')}</Text>
          {shop.fixes.widen ? (
            <ActionButton label={prefsT('fixWiden')} variant="secondary" onPress={shop.fixes.widen} />
          ) : null}
          {shop.fixes.allMarkets ? (
            <ActionButton label={prefsT('fixAllMarkets')} variant="secondary" onPress={shop.fixes.allMarkets} />
          ) : null}
        </>
      )}
    </View>
  );
};
