import { useUnstableNativeVariable } from 'nativewind';
import { Pressable, Text, View } from 'react-native';

import { formatShare } from '@/components/charts/spending-ring/spending-ring.helpers';
import { AppIcon } from '@/components/icons/app-icon/app-icon.component';
import { ChainLogo } from '@/components/indicators/chain-logo/chain-logo.component';
import { AppIconEnum } from '@/components/icons/app-icon/app-icon.types';
import { useLocale } from '@/context/locale/useLocale.hook';
import { formatDenars } from '@/utils/helpers/format.helpers';

import type { ISpendingSliceRowProps } from './spending-slice-row.types';

// One part of the spending ring: its color, a market's logo, name, share and amount
export const SpendingSliceRow = ({ slice, chain, isSelected, opens, onPress }: ISpendingSliceRowProps) => {
  const { locale } = useLocale();
  // the ring's own color, a theme token the class names don't have
  const color = String(useUnstableNativeVariable(`--${slice.token}`) ?? '');

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ selected: isSelected }}
      onPress={onPress}
      className={`min-h-11 flex-row items-center gap-3 rounded-control px-2 py-2 active:opacity-60 ${isSelected ? 'bg-background' : ''}`}
    >
      <View style={{ backgroundColor: color }} className="h-3 w-3 rounded-chip" />
      {chain?.logoUrl ? <ChainLogo chain={chain} /> : null}
      <Text numberOfLines={1} className={`flex-1 text-base text-foreground ${isSelected ? 'font-semibold' : ''}`}>
        {slice.label}
      </Text>
      <Text className="text-sm text-slate">{formatShare(slice.share)}</Text>
      <Text className="min-w-20 text-right text-base font-medium text-foreground">
        {formatDenars(Math.round(slice.amount), locale)}
      </Text>
      {opens ? <AppIcon name={AppIconEnum.ChevronRight} size={16} token="slate" /> : <View className="w-4" />}
    </Pressable>
  );
};
