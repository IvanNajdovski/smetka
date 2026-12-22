import { useMemo, useState } from 'react';
import { Pressable, Text, View } from 'react-native';
import { useTranslations } from 'use-intl';

import { ActionButton } from '@/components/buttons/action-button/action-button.component';
import { ConfirmButton } from '@/components/buttons/confirm-button/confirm-button.component';
import { ListLineCard } from '@/components/cards/list-line-card/list-line-card.component';
import { BudgetNote } from '@/components/cards/shop-recommendation-card/shop-recommendation-card.helpers';
import { ChainLogo } from '@/components/indicators/chain-logo/chain-logo.component';
import { useLocale } from '@/context/locale/useLocale.hook';
import { useShoppingList } from '@/context/shopping-list/useShoppingList.hook';
import { groupByStop } from '@/hooks/use-shop-plan/use-shop-plan.helpers';
import { formatDenars } from '@/utils/helpers/format.helpers';

import type { IShopTripStepProps } from './shop-trip-step.types';

// Shopping's third step, in the store (apps/web's shop-trip-step): the
// products by stop (one section per store of the trip, with its subtotal;
// what no stop has last), ticked off as they go in the basket. Finish:
// signed in, what was bought is ticked on the lists it came from.
export const ShopTripStep = ({ session, trip, priceOf, isPriced, onFinished, onSaveAsList }: IShopTripStepProps) => {
  const t = useTranslations('Shop');
  const today = useTranslations('Today');
  const { locale } = useLocale();
  const { saveState } = useShoppingList();
  const [failed, setFailed] = useState(false);
  const [closed, setClosed] = useState<string[]>([]);

  const groups = useMemo(() => groupByStop(session.items, trip), [session.items, trip]);
  const storePrice = useMemo(
    () => new Map(trip?.stores.flatMap((s) => s.items.map((i) => [i.goldProductId, i.price] as const)) ?? []),
    [trip],
  );
  const done = session.items.filter((i) => i.checked).length;
  const priceFor = (id: string) => storePrice.get(id) ?? priceOf(id);
  const spent = session.items.filter((i) => i.checked).reduce((sum, i) => sum + (priceFor(i.id) ?? 0) * i.qty, 0);
  // signed in, Finish writes to the account: not while edits wait to be sent
  const isOffline = session.mode !== 'guest' && saveState === 'failed';
  const actions = { setQty: session.setQty, toggleChecked: session.toggleChecked, remove: session.remove };

  const finish = async () => {
    setFailed(false);
    if (await session.finish()) onFinished();
    else setFailed(true);
  };

  if (session.items.length === 0)
    return (
      <View className="items-center rounded-card border border-dashed border-line px-6 py-10">
        <Text className="font-medium text-foreground">{t('emptyTitle')}</Text>
      </View>
    );

  return (
    <View className="gap-3">
      <View className="gap-3 rounded-card border border-line bg-surface p-4">
        <View className="flex-row items-start justify-between gap-3">
          <View className="flex-1">
            <Text className="text-xs text-slate">{trip ? t('tripTotal') : t('estimateLabel')}</Text>
            <Text className="text-2xl font-semibold text-foreground">
              {trip ? formatDenars(trip.total, locale) : '—'}
            </Text>
            {spent > 0 ? (
              <Text className="text-xs text-slate">{t('inBasket', { amount: formatDenars(spent, locale) })}</Text>
            ) : null}
          </View>
          {trip ? <BudgetNote total={trip.total} budget={session.budget} /> : null}
        </View>
        <View className="h-2 overflow-hidden rounded-full bg-line">
          <View className="h-2 bg-teal" style={{ width: `${(100 * done) / session.items.length}%` }} />
        </View>
        <Text className="text-xs text-slate">{today('progress', { done, total: session.items.length })}</Text>
      </View>

      {groups.map((group) => {
        const left = group.items.filter((i) => !i.checked).length;
        const isOpen = !closed.includes(group.key);
        const store = group.store;
        return (
          <View key={group.key} className="rounded-card border border-line bg-surface">
            <Pressable
              accessibilityRole="button"
              accessibilityState={{ expanded: isOpen }}
              onPress={() => setClosed((c) => (isOpen ? [...c, group.key] : c.filter((k) => k !== group.key)))}
              className="min-h-14 flex-row items-center gap-3 px-3 py-2"
            >
              {store ? <ChainLogo chain={store.chain} size={24} /> : null}
              <View className="flex-1">
                <Text numberOfLines={1} className={`font-semibold ${group.key === 'elsewhere' ? 'text-amber' : 'text-foreground'}`}>
                  {store ? t('buyAt', { store: store.chain.name }) : group.key === 'elsewhere' ? t('notAtStops') : t('allProducts')}
                </Text>
                {store && store.name !== store.chain.name ? (
                  <Text numberOfLines={1} className="text-xs text-slate">
                    {store.name}
                  </Text>
                ) : null}
              </View>
              {store ? <Text className="text-sm font-semibold text-foreground">{formatDenars(store.subtotal, locale)}</Text> : null}
              <Text className={`text-xs ${left === 0 ? 'text-teal' : 'text-slate'}`}>
                {left === 0 ? '✓' : `${group.items.length - left}/${group.items.length}`}
              </Text>
              <Text className="text-slate">{isOpen ? '▴' : '▾'}</Text>
            </Pressable>
            {isOpen ? (
              <View className="border-t border-line px-3">
                {group.items.map((item) => (
                  <ListLineCard
                    key={item.id}
                    item={item}
                    price={priceFor(item.id)}
                    isUnpriced={isPriced && priceFor(item.id) === undefined}
                    actions={actions}
                  />
                ))}
              </View>
            ) : null}
          </View>
        );
      })}

      {failed ? (
        <View className="gap-2 rounded-control bg-danger-soft p-3">
          <Text accessibilityRole="alert" className="text-sm text-foreground">
            {t(session.mode === 'trip' ? 'finishFailedTrip' : 'finishFailed')}
          </Text>
          {session.mode === 'trip' ? (
            <ConfirmButton
              label={t('endAnyway')}
              confirmLabel={t('endAnywayConfirm')}
              onConfirm={() => void session.discard().then(onFinished)}
            />
          ) : null}
        </View>
      ) : null}
      {onSaveAsList ? <ActionButton label={t('saveAsList')} variant="secondary" onPress={onSaveAsList} /> : null}
      <ActionButton
        label={t('finish')}
        disabled={session.isBusy || session.isSaving || done === 0}
        loading={session.isBusy}
        onPress={() => void finish()}
      />
      <Text className="text-center text-xs text-slate">
        {isOffline ? t('finishOffline') : t(session.mode === 'trip' ? 'finishHintTrip' : 'finishHint')}
      </Text>
    </View>
  );
};
