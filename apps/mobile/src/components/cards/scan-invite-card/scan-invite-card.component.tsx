import { router } from 'expo-router';
import { Text, View } from 'react-native';
import { useTranslations } from 'use-intl';

import { ActionButton } from '@/components/buttons/action-button/action-button.component';

import type { IScanInviteCardProps } from './scan-invite-card.types';

// In the spending card's place while there's no spending: the way to scan the
// first receipt, or why the ones scanned don't count and what helps
export const ScanInviteCard = ({ isSignedIn, uncounted }: IScanInviteCardProps) => {
  const t = useTranslations('Home');
  return (
    <View className="gap-4 rounded-card border border-line p-5">
      <View className="gap-2">
        <Text className="text-xl font-semibold text-foreground">
          {uncounted ? t('uncountedTitle', { count: uncounted }) : t('scanTitle')}
        </Text>
        <Text className="text-base text-slate">{uncounted ? t('uncountedText') : t('scanText')}</Text>
      </View>
      <ActionButton
        label={isSignedIn ? t('scanAction') : t('signInAction')}
        onPress={() => router.push(isSignedIn ? '/capture' : '/login')}
      />
      {uncounted ? (
        <ActionButton label={t('seeReceipts')} variant="secondary" onPress={() => router.navigate('/receipts')} />
      ) : null}
    </View>
  );
};
