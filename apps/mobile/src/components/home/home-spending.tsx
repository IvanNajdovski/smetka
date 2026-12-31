import type { ISpendingSummary } from '@smetka/shared-types';
import type { UseQueryResult } from '@tanstack/react-query';
import { View } from 'react-native';
import { useTranslations } from 'use-intl';

import { useReceiptsInfiniteQuery } from '@/api/queries/receipts/receipts.queries';
import { ActionButton } from '@/components/buttons/action-button/action-button.component';
import { ScanInviteCard } from '@/components/cards/scan-invite-card/scan-invite-card.component';
import { SpendingBreakdownCard } from '@/components/cards/spending-breakdown-card/spending-breakdown-card.component';
import { AccountError } from '@/components/indicators/account-error/account-error.component';
import { FormBanner } from '@/components/inputs/form-banner/form-banner.component';
import { useAuth } from '@/context/auth/useAuth.hook';

interface IHomeSpendingProps {
  spending: Pick<UseQueryResult<ISpendingSummary>, 'data' | 'isError' | 'refetch'>;
}

// Home's spending, or what stands in for it: signed out or without receipts
// the invitation to scan, and what didn't load with a way to retry
export const HomeSpending = ({ spending }: IHomeSpendingProps) => {
  const { isAuthenticated, isUserFailed } = useAuth();
  const t = useTranslations();
  const isEmpty = isAuthenticated && spending.data?.months.length === 0;
  // receipts whose total couldn't be checked aren't spending, but they were scanned
  const receipts = useReceiptsInfiniteQuery(isEmpty);

  if (isUserFailed) return <AccountError />;
  if (!isAuthenticated) return <ScanInviteCard isSignedIn={false} uncounted={0} />;
  if (spending.data?.months.length) return <SpendingBreakdownCard months={spending.data.months} />;
  if (spending.data)
    return receipts.isLoading ? null : (
      <ScanInviteCard isSignedIn uncounted={receipts.data?.pages[0]?.items.length ?? 0} />
    );
  return spending.isError ? (
    <View className="gap-3">
      <FormBanner tone="error">{t('Home.spendingError')}</FormBanner>
      <ActionButton label={t('Search.retry')} variant="secondary" onPress={() => void spending.refetch()} />
    </View>
  ) : null;
};
