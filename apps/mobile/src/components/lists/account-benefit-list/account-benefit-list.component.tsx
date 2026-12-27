import { Text, View } from 'react-native';
import { useTranslations } from 'use-intl';

import { AppIcon } from '@/components/icons/app-icon/app-icon.component';
import { AppIconEnum } from '@/components/icons/app-icon/app-icon.types';
import { RECEIPTS_ENABLED } from '@/utils/constants/features.constants';

import type { IAccountBenefitListProps } from './account-benefit-list.types';

const BENEFITS = [
  ...(RECEIPTS_ENABLED ? [{ key: 'receipts', icon: AppIconEnum.Receipt } as const] : []),
  { key: 'lists', icon: AppIconEnum.List },
  { key: 'everywhere', icon: AppIconEnum.User },
  { key: 'followed', icon: AppIconEnum.Heart },
] as const;

// Sign in and Create account: what an account adds: receipts and spending
// (while RECEIPTS_ENABLED), and to the shopping list
// (several lists, the same lists on smetka.mk and shared from there, the
// phone's list moved in) and followed products.
export const AccountBenefitList = ({ className = '' }: IAccountBenefitListProps) => {
  const t = useTranslations('Auth');

  return (
    <View className={`gap-4 ${className}`}>
      {BENEFITS.map(({ key, icon }) => (
        <View key={key} className="flex-row gap-3">
          <View className="h-9 w-9 items-center justify-center rounded-control bg-teal-soft">
            <AppIcon name={icon} token="teal" size={20} />
          </View>
          <View className="flex-1 gap-0.5">
            <Text className="text-base font-medium text-foreground">{t(`benefit.${key}.title`)}</Text>
            <Text className="text-sm text-slate">{t(`benefit.${key}.text`)}</Text>
          </View>
        </View>
      ))}
    </View>
  );
};
