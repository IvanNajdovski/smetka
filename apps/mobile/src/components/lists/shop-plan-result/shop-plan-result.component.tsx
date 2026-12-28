import { ProductActions } from '@/components/buttons/product-actions/product-actions.component';
import { ShopPlanAreaEnum } from '@smetka/shared-types';
import { atClosestStores, shopOptions, shareOut } from '@smetka/api-client';
import { useMemo, useState } from 'react';
import { Pressable, ScrollView, Switch, Text, View } from 'react-native';
import { useTranslations } from 'use-intl';

import { ShoppingRoute } from '@/components/maps/shopping-route.component';
import { ActionButton } from '@/components/buttons/action-button/action-button.component';
import { useShownByDefault } from '@/hooks/use-shown-by-default/use-shown-by-default.hook';
import { SHOP_OPTIONS_HIDDEN_STORAGE_KEY } from '@/utils/constants/storage.constants';
import { formatDenars } from '@/utils/helpers/format.helpers';
import { localName } from '@/utils/helpers/locale-name.helpers';

import type { IStopClosest } from '@/components/cards/plan-stop-card/plan-stop-card.types';

import { alternativeChoice, alternativeText } from './shop-plan-result.helpers';
import type { IShopPlanResultProps } from './shop-plan-result.types';

export const ShopPlanResult = ({
  result,
  locale,
  total,
  start,
  preference,
  budget,
  fixes,
  items,
  preferredChainIds = [],
  picked,
  onPick,
  onToggleClosed,
}: IShopPlanResultProps) => {
  const tp = useTranslations('ShopPrefs');
  const t = useTranslations('Plan');
  const today = useTranslations('Today');
  const labels = useTranslations('ListBook');
  const to = useTranslations('OpenDay');
  // the option picked before (kept on the phone), else the one answer
  const [selected, setSelected] = useState<string | undefined>(picked?.id);
  const [only, setOnly] = useState<boolean | undefined>(picked?.only);
  // chains switched to their nearest store, for the shown option only
  const [closest, setClosest] = useState<string[]>(picked?.closest ?? []);
  const { isShown: showOptions, toggle: toggleOptions } = useShownByDefault(SHOP_OPTIONS_HIDDEN_STORAGE_KEY);
  const opts = useMemo(() => shopOptions(result, preference), [result, preference]);
  const { mix, mixStore, primary, stores, options, addsProducts, mixRecommended, distanceUnknown } = opts;
  const choices = [
    ...(mix && mixStore ? [{ id: 'mix', title: t('mix'), store: mixStore, trip: mix.plan, canLimit: addsProducts }] : []),
    ...stores.map((store) => {
      const trip = options.get(store.storeId)!;
      return { id: store.storeId, title: store.chain.name, store, trip, canLimit: trip.stores.length > 1 };
    }),
  ];
  const preferred = stores.find((s) => preferredChainIds.includes(s.chain.id));
  // the one answer (docs/shopping-flow.md, section 2): the split only when
  // shopOptions' travel rule picks it, else one store with all of the list
  const defaultId = preferred?.storeId ?? (mixRecommended ? 'mix' : primary?.storeId);
  // the answer (or the kept pick) opens first in the row; a later pick
  // doesn't move the cards
  const [openedOn] = useState(picked?.id);
  const leadId = choices.some((c) => c.id === openedOn) ? openedOn : defaultId;
  const ordered = [...choices.filter((c) => c.id === leadId), ...choices.filter((c) => c.id !== leadId)];
  const isDefault = selected === undefined;
  const choice = choices.find((c) => c.id === selected) ?? choices.find((c) => c.id === defaultId);
  const limited = (only ?? (isDefault && choice?.id !== 'mix')) && choice?.canLimit;
  const usual = limited && choice ? shareOut([choice.store], result.products) : choice?.trip;
  const plan = usual && atClosestStores(usual, result.products, closest);
  if (!plan || plan.stores.length === 0)
    return (
      <View className="gap-3">
        <Text className="text-base text-slate">{t('noStores')}</Text>
        {fixes?.widen ? <ActionButton label={tp('fixWiden')} variant="secondary" onPress={fixes.widen} /> : null}
        {fixes?.allMarkets ? (
          <ActionButton label={tp('fixAllMarkets')} variant="secondary" onPress={fixes.allMarkets} />
        ) : null}
      </View>
    );
  const covered = total - plan.missing.length;
  const closed = result.closedStores;
  const budgetLine = budget
    ? [
        tp('budgetPlan', { estimate: formatDenars(plan.total, locale), budget: formatDenars(budget, locale) }),
        covered < total ? tp('budgetPriced', { priced: covered, total }) : null,
      ]
        .filter(Boolean)
        .join(' · ')
    : undefined;

  // the one line under the answer, while it is the recommended one
  const altText = isDefault && !preferred ? alternativeText(opts, total, locale, t) : undefined;
  // a pick is the trip the Shopping step groups by
  const pick = (id: string, isOnly: boolean, atClosest: string[] = []) => {
    setSelected(id);
    setOnly(isOnly);
    setClosest(atClosest);
    onPick?.({ id, only: isOnly, closest: atClosest });
  };
  // each stop's "Closest store" switch, and what flipping it changes in the total
  const closestOf = (chainId: string): IStopClosest | undefined => {
    const stop = usual?.stores.find((s) => s.chain.id === chainId);
    if (!choice || !usual || !stop?.closest) return undefined;
    const isOn = closest.includes(chainId);
    const flipped = isOn ? closest.filter((c) => c !== chainId) : [...closest, chainId];
    const other = atClosestStores(usual, result.products, flipped);
    return {
      isOn,
      usual: stop,
      nearest: stop.closest,
      extra: Math.round((isOn ? plan.total - other.total : other.total - plan.total) * 100) / 100,
      onToggle: () => pick(choice.id, Boolean(limited), flipped),
    };
  };
  const pickAlternative = () => {
    const next = alternativeChoice(opts);
    if (next) pick(next.id, next.only);
  };
  const shown = showOptions ? ordered : choices.filter((c) => c.id === choice?.id);

  const checked = new Set(items.filter((i) => i.checked).map((i) => i.id));
  const basket = plan.stores
    .flatMap((s) => s.items)
    .filter((i) => checked.has(i.goldProductId))
    .reduce((sum, i) => sum + (i.price ?? 0) * (i.quantity ?? 1), 0);
  const single = result.plans.find((p) => p.maxStores === 1);
  const sameBasket =
    single &&
    single.missing.length === plan.missing.length &&
    single.missing.every((item) => plan.missing.some((other) => other.goldProductId === item.goldProductId));
  const savings = sameBasket && plan.stores.length > 1 ? single.total - plan.total : undefined;

  return (
    <View className="gap-4">
      <View className="-mb-2 flex-row items-center justify-between gap-3">
        <Text className="shrink text-sm text-slate">
          {result.area === ShopPlanAreaEnum.Nearby
            ? t('nearby', { km: result.radiusKm ?? 0 })
            : t('inTown', { town: result.town ?? '' })}
        </Text>
        {choices.length > 1 ? (
          <Pressable
            accessibilityRole="button"
            accessibilityState={{ expanded: showOptions }}
            hitSlop={10}
            onPress={toggleOptions}
            className="shrink-0 active:opacity-60"
          >
            <Text className="text-sm font-medium text-teal">
              {showOptions ? t('hideOptions') : `${t('otherOptions')} (${choices.length - shown.length})`}
            </Text>
          </Pressable>
        ) : null}
      </View>
      {/* Sundays and holidays: which stores the answer left out */}
      {closed ? (
        <View className="-mt-2 gap-1">
          <Text className="text-sm text-slate">
            {to(closed.mode === 'hidden' && closed.reason === 'holiday' ? 'hiddenHoliday' : closed.mode)}
          </Text>
          {closed.mode !== 'allClosed' && onToggleClosed ? (
            <Pressable
              accessibilityRole="button"
              hitSlop={10}
              onPress={() => onToggleClosed(closed.mode === 'hidden')}
              className="self-start active:opacity-60"
            >
              <Text className="text-sm font-medium text-teal">{to(closed.mode === 'hidden' ? 'showClosed' : 'hideClosed')}</Text>
            </Pressable>
          ) : null}
        </View>
      ) : null}
      {preferredChainIds.length > 0 && !preferred && <Text className="text-sm text-slate">{labels('unavailable')}</Text>}
        <>
          <ScrollView horizontal contentContainerClassName="gap-2 pb-2" showsHorizontalScrollIndicator={false}>
            {shown.map((option) => {
              const active = option.id === choice?.id;
              const trip = active ? plan : option.trip;
              return (
                <Pressable
                  key={option.id}
                  accessibilityRole="tab"
                  accessibilityState={{ selected: active }}
                  onPress={() => {
                    pick(option.id, false);
                  }}
                  className={`w-48 gap-1 rounded-card border p-3 ${active ? 'border-teal bg-teal-soft' : 'border-line bg-surface'}`}
                >
                  <Text className="font-semibold text-foreground">
                    {active && limited ? option.store.chain.name : option.title}
                  </Text>
                  {/* the store's own name, unless it only repeats the chain's */}
                  {trip.stores.length > 1 || trip.stores[0]?.name !== option.store.chain.name ? (
                    <Text className="text-xs text-slate">
                      {trip.stores.length === 1 ? trip.stores[0].name : trip.stores.map((s) => s.chain.name).join(' / ')}
                    </Text>
                  ) : null}
                  <Text className="text-lg font-semibold text-foreground">{formatDenars(trip.total, locale)}</Text>
                  <Text className="text-xs text-slate">
                    {t('found', { found: total - trip.missing.length, total })}
                  </Text>
                </Pressable>
              );
            })}
          </ScrollView>
          {choice?.canLimit ? (
            <View className="flex-row items-center justify-between gap-3">
              <Text className="flex-1 text-base text-foreground">
                {t('shopOnlyAt', { store: choice.store.chain.name })}
              </Text>
              <Switch
                accessibilityLabel={t('shopOnlyAt', { store: choice.store.chain.name })}
                value={!!limited}
                onValueChange={(value) => choice && pick(choice.id, value)}
              />
            </View>
          ) : null}
          {budgetLine ? <Text className="text-sm text-foreground">{budgetLine}</Text> : null}
          {distanceUnknown && isDefault ? <Text className="text-xs text-slate">{tp('closestUnknown')}</Text> : null}
          {altText ? (
            <Pressable accessibilityRole="button" onPress={pickAlternative} className="py-1">
              <Text className="text-base font-medium text-teal">{altText} →</Text>
            </Pressable>
          ) : null}
        </>
      <Text className="rounded-xl bg-teal-soft p-3 text-base font-medium text-foreground">
        {today('tripBasket')} · {formatDenars(basket, locale)}
      </Text>
      <ShoppingRoute
        start={start}
        stores={plan.stores}
        alternatives={stores}
        locale={locale}
        total={plan.total}
        savings={savings}
        closestOf={closestOf}
      />
      {plan.missing.length > 0 ? (
        <View className="gap-1 rounded-card border border-amber p-4">
          <Text className="text-sm font-medium text-amber">{t('missing')}</Text>
          {plan.missing.map((item) => (
            <View key={item.goldProductId} className="flex-row items-center gap-2">
              <Text className="flex-1 text-sm text-foreground">
                {localName(locale, { mk: item.name, en: item.nameEn })}
              </Text>
              <ProductActions
                details={item}
                goldProductId={item.goldProductId}
                name={localName(locale, { mk: item.name, en: item.nameEn })}
              />
            </View>
          ))}
        </View>
      ) : null}
    </View>
  );
};
