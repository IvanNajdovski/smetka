import { ProductActions } from '@/components/buttons/product-actions/product-actions.component';
import { ShopPlanAreaEnum } from '@smetka/shared-types';
import { shopOptions, shareOut } from '@smetka/api-client';
import { useEffect, useMemo, useState } from 'react';
import { Pressable, ScrollView, Switch, Text, View } from 'react-native';
import { useTranslations } from 'use-intl';

import { ShoppingRoute } from '@/components/maps/shopping-route.component';
import { ActionButton } from '@/components/buttons/action-button/action-button.component';
import { SHOP_OPTIONS_HIDDEN_STORAGE_KEY } from '@/utils/constants/storage.constants';
import { formatDenars } from '@/utils/helpers/format.helpers';
import { localName } from '@/utils/helpers/locale-name.helpers';
import { StorageServices } from '@/utils/services/storage.services';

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
}: IShopPlanResultProps) => {
  const tp = useTranslations('ShopPrefs');
  const t = useTranslations('Plan');
  const today = useTranslations('Today');
  const labels = useTranslations('ListBook');
  // the option picked before (kept on the phone), else the one answer
  const [selected, setSelected] = useState<string | undefined>(picked?.id);
  const [only, setOnly] = useState<boolean | undefined>(picked?.only);
  // every option shows until the user hides them, which the phone remembers
  const [showOptions, setShowOptions] = useState(true);
  useEffect(() => {
    void StorageServices.get<boolean>(SHOP_OPTIONS_HIDDEN_STORAGE_KEY).then((isHidden) => {
      if (isHidden) setShowOptions(false);
    });
  }, []);
  const toggleOptions = () => {
    void StorageServices.set(SHOP_OPTIONS_HIDDEN_STORAGE_KEY, showOptions);
    setShowOptions(!showOptions);
  };
  const opts = useMemo(() => shopOptions(result, preference), [result, preference]);
  const { mix, primary, stores, options, addsProducts, mixRecommended, distanceUnknown } = opts;
  const choices = [
    ...(mix && primary ? [{ id: 'mix', title: t('mix'), store: primary, trip: mix.plan, canLimit: addsProducts }] : []),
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
  const plan = limited && choice ? shareOut([choice.store], result.products) : choice?.trip;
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
  const pick = (id: string, isOnly: boolean) => {
    setSelected(id);
    setOnly(isOnly);
    onPick?.({ id, only: isOnly });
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
  const found = total - plan.missing.length;
  const single = result.plans.find((p) => p.maxStores === 1);
  const sameBasket =
    single &&
    single.missing.length === plan.missing.length &&
    single.missing.every((item) => plan.missing.some((other) => other.goldProductId === item.goldProductId));
  const savings = sameBasket && plan.stores.length > 1 ? single.total - plan.total : undefined;

  return (
    <View className="gap-4">
      <Text className="text-sm text-slate">
        {result.area === ShopPlanAreaEnum.Nearby
          ? t('nearby', { km: result.radiusKm ?? 0 })
          : t('inTown', { town: result.town ?? '' })}
      </Text>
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
                  <Text className="text-xs text-slate">
                    {trip.stores.length === 1 ? trip.stores[0].name : trip.stores.map((s) => s.chain.name).join(' + ')}
                  </Text>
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
          {choices.length > 1 ? (
            <Pressable
              accessibilityRole="button"
              accessibilityState={{ expanded: showOptions }}
              onPress={toggleOptions}
              className="py-1"
            >
              <Text className="text-sm text-slate underline">
                {showOptions ? t('hideOptions') : `${t('otherOptions')} (${choices.length - shown.length})`}
              </Text>
            </Pressable>
          ) : null}
        </>
      <View className="flex-row items-end justify-between">
        <View>
          <Text className="text-sm text-slate">{t('total')}</Text>
          <Text className="text-2xl font-semibold text-foreground">{formatDenars(plan.total, locale)}</Text>
        </View>
        <Text className="text-sm text-slate">{t('found', { found, total })}</Text>
      </View>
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
