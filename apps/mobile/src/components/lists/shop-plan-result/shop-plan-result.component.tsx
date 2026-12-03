import { ShopPlanAreaEnum } from '@smetka/shared-types';
import { Text, View } from 'react-native';
import { useTranslations } from 'use-intl';

import { PlanStopCard } from '@/components/cards/plan-stop-card/plan-stop-card.component';
import { SegmentedControl } from '@/components/inputs/segmented-control/segmented-control.component';
import { formatDenars } from '@/utils/helpers/format.helpers';
import { localName } from '@/utils/helpers/locale-name.helpers';

import type { IShopPlanResultProps } from './shop-plan-result.types';

// A "where to buy" answer: 1 / 2 / 3 stores, the total, each stop, what's missing
export const ShopPlanResult = ({ result, maxStores, onMaxStores, locale, total }: IShopPlanResultProps) => {
  const t = useTranslations('Plan');

  const plan = result.plans.find((p) => p.maxStores === maxStores) ?? result.plans[0];
  if (!plan || plan.stores.length === 0) return <Text className="text-base text-slate">{t('noStores')}</Text>;

  const found = total - plan.missing.length;

  return (
    <View className="gap-4">
      <Text className="text-sm text-slate">
        {result.area === ShopPlanAreaEnum.Nearby
          ? t('nearby', { km: result.radiusKm ?? 0 })
          : t('inTown', { town: result.town ?? '' })}
      </Text>
      {result.plans.length > 1 ? (
        <SegmentedControl
          label={t('title')}
          options={result.plans.map((p) => ({ value: String(p.maxStores), label: t('storesTab', { count: p.maxStores }) }))}
          value={String(plan.maxStores)}
          onChange={(value) => onMaxStores(Number(value))}
        />
      ) : null}
      <View className="flex-row items-end justify-between">
        <View>
          <Text className="text-sm text-slate">{t('total')}</Text>
          <Text className="text-2xl font-semibold text-foreground">{formatDenars(plan.total, locale)}</Text>
        </View>
        <Text className="text-sm text-slate">{t('found', { found, total })}</Text>
      </View>
      {plan.stores.map((store, i) => (
        <PlanStopCard key={store.storeId} store={store} stop={plan.stores.length > 1 ? i + 1 : undefined} />
      ))}
      {plan.missing.length > 0 ? (
        <View className="gap-1 rounded-card border border-amber p-4">
          <Text className="text-sm font-medium text-amber">{t('missing')}</Text>
          {plan.missing.map((item) => (
            <Text key={item.goldProductId} className="text-sm text-foreground">
              {localName(locale, { mk: item.name, en: item.nameEn })}
            </Text>
          ))}
        </View>
      ) : null}
    </View>
  );
};
