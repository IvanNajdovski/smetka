import { ActivityIndicator, Text, View } from 'react-native';
import { useTranslations } from 'use-intl';

import { ActionButton } from '@/components/buttons/action-button/action-button.component';
import { ShopPlanResult } from '@/components/lists/shop-plan-result/shop-plan-result.component';
import { useLocale } from '@/context/locale/useLocale.hook';

import type { IShopWhereStepProps } from './shop-where-step.types';

// Shopping's second step (apps/web's shop-where-step): the one answer, its
// alternative and every other store, the route and what the stores lack
// (`ShopPlanResult`); the store picked here is kept on the phone and is the
// trip the Shopping step groups by.
export const ShopWhereStep = ({
  session,
  shop,
  preferredChainIds,
  picked,
  onPick,
  onBack,
  onStart,
  startLabel,
  isStartDisabled,
}: IShopWhereStepProps) => {
  const t = useTranslations('Shop');
  const plan = useTranslations('Plan');
  const { locale } = useLocale();
  const place = shop.place;

  return (
    <View className="gap-4">
      {!place ? (
        <Text className="text-sm text-slate">{t('needStart')}</Text>
      ) : shop.isLoading ? (
        <ActivityIndicator className="py-8 text-teal" />
      ) : shop.isError ? (
        <View className="gap-3">
          <Text className="text-sm text-danger">{plan('loadError')}</Text>
          <ActionButton label={plan('tryAgain')} variant="secondary" onPress={shop.retry} />
        </View>
      ) : shop.result ? (
        <ShopPlanResult
          result={shop.result}
          locale={locale}
          total={shop.result.products.length}
          start={'lat' in place ? place : undefined}
          preference={shop.preference}
          budget={session.budget}
          fixes={shop.fixes}
          items={session.items}
          preferredChainIds={preferredChainIds}
          picked={picked}
          onPick={onPick}
        />
      ) : null}
      <View className="flex-row gap-3">
        <View className="flex-1">
          <ActionButton label={t('backToProducts')} variant="secondary" onPress={onBack} />
        </View>
        <View className="flex-1">
          <ActionButton label={startLabel} disabled={isStartDisabled} onPress={onStart} />
        </View>
      </View>
    </View>
  );
};
