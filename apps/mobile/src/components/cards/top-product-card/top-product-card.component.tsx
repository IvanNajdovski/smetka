import { ProductActions } from '@/components/buttons/product-actions/product-actions.component';
import { Text, View } from 'react-native';
import { useTranslations } from 'use-intl';

import { useLocale } from '@/context/locale/useLocale.hook';
import { formatDenars, formatQty } from '@/utils/helpers/format.helpers';

import type { ITopProductCardProps } from './top-product-card.types';

export const TopProductCard = ({ product, rank }: ITopProductCardProps) => {
  const { locale } = useLocale();
  const t = useTranslations('Spending');

  return (
    <View className="flex-row items-center gap-3 border-b border-ink-2 py-3">
      <Text className="w-6 text-sm text-slate">{rank}.</Text>
      <View className="flex-1 gap-0.5">
        <Text className="text-base text-foreground" numberOfLines={2}>
          {product.name}
        </Text>
        <Text className="text-xs text-slate">
          {t('bought', { qty: formatQty(product.qty, locale), count: product.lineCount })}
        </Text>
      </View>
      <Text className="text-base font-medium text-foreground">{formatDenars(product.total, locale)}</Text>
      {product.goldProductId && (
        <ProductActions details={product} goldProductId={product.goldProductId} name={product.name} />
      )}
    </View>
  );
};
