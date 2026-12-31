import { Pressable, Text, View } from 'react-native';
import { useTranslations } from 'use-intl';

import { ProductImage } from '@/components/indicators/product-image/product-image.component';
import { useLocale } from '@/context/locale/useLocale.hook';
import { formatDate, formatDenars, formatQty } from '@/utils/helpers/format.helpers';
import { localName } from '@/utils/helpers/locale-name.helpers';

import type { ISpendingItemCardProps } from './spending-item-card.types';

// What was spent on one product that month, or one receipt line still to
// sort, with where and when it was bought
export const SpendingItemCard = ({ item, onPress }: ISpendingItemCardProps) => {
  const { locale } = useLocale();
  const t = useTranslations('Spending');
  const place = [item.chainName, item.purchasedAt ? formatDate(item.purchasedAt) : undefined].filter(Boolean).join(' · ');

  return (
    <Pressable
      accessibilityRole="button"
      onPress={onPress}
      className="flex-row items-center gap-3 rounded-card border border-line bg-surface p-3 active:opacity-70"
    >
      <View className="h-14 w-14 overflow-hidden rounded-control bg-photo p-1">
        <ProductImage imageUrl={item.imageUrl} iconSize={20} />
      </View>
      <View className="flex-1 gap-0.5">
        <Text numberOfLines={2} className="text-base text-foreground">
          {localName(locale, { mk: item.name, en: item.nameEn })}
        </Text>
        <Text className="text-sm text-slate">
          {place || t('bought', { qty: formatQty(item.qty, locale), count: item.lineCount })}
        </Text>
      </View>
      <Text className="text-base font-medium text-foreground">{formatDenars(item.total, locale)}</Text>
    </Pressable>
  );
};
