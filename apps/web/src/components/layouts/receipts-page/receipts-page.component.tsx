'use client';

import { Skeleton } from '@smetka/ui';
import { useTranslations } from 'next-intl';
import { DocumentTextIcon } from '@heroicons/react/24/outline';

import { useCostOverTimeQuery, useDeleteReceiptMutation, useReceiptsQuery, useSpendingQuery } from '@/api/queries/receipts/receipts.queries';
import { useAuth } from '@/context/auth/useAuth.hook';

import { ReceiptSummaryCard } from '@/components/cards/receipt-summary-card/receipt-summary-card.component';
import { CostOverTimeChart } from '@/components/charts/cost-over-time-chart/cost-over-time-chart.component';
import { ReceiptWorthToday } from '@/components/cards/receipt-worth-today/receipt-worth-today.component';
import { ScanReceiptButton } from '@/components/buttons/scan-receipt-button/scan-receipt-button.component';
import { AccountShell } from '@/components/layouts/account-shell/account-shell.component';

// /receipts: what all the receipts would cost today, then everything the
// user scanned, newest first, 20 at a time, each with Remove
export const ReceiptsPage = () => {
  const t = useTranslations('Account');
  const { isAuthenticated } = useAuth();
  const spending = useSpendingQuery(isAuthenticated);
  const cost = useCostOverTimeQuery(isAuthenticated);
  const deleteReceipt = useDeleteReceiptMutation();
  const { data, isLoading, isError, hasNextPage, fetchNextPage, isFetchingNextPage } = useReceiptsQuery(isAuthenticated);

  const receipts = data?.pages.flatMap((p) => p.items) ?? [];

  return (
    <AccountShell
      title="Receipts"
      description="Every receipt you scanned, with what we matched on it."
    >
      {isLoading ? (
        <div className="flex flex-col gap-3">
          {[0, 1, 2].map((i) => (
            <Skeleton key={i} className="h-24 rounded-card" />
          ))}
        </div>
      ) : isError ? (
        <p className="text-sm text-danger">Your receipts couldn&apos;t be loaded. Try again.</p>
      ) : receipts.length === 0 ? (
        <div className="flex flex-col items-center gap-3 rounded-card border border-dashed border-line px-4 py-12 text-center">
          <DocumentTextIcon aria-hidden className="size-10 text-slate" />
          <p className="max-w-sm text-sm text-ink-2">
            No receipts yet. Scan one to see what you bought, matched to our products, with their prices at every chain.
          </p>
          <ScanReceiptButton />
        </div>
      ) : (
        <div className="flex flex-col gap-3">
          {spending.data?.worthToday ? (
            <section aria-labelledby="worth-today" className="rounded-card border border-line bg-background p-4">
              <h2 id="worth-today" className="mb-3 text-sm font-semibold text-foreground">
                {t('worthTitle')}
              </h2>
              <ReceiptWorthToday worth={spending.data.worthToday} isSummary />
              {cost.data && cost.data.weeks.length > 1 ? (
                <div className="mt-5 border-t border-line pt-4">
                  <CostOverTimeChart data={cost.data} title={t('costTitleAll')} />
                </div>
              ) : null}
            </section>
          ) : null}
          <ul className="flex flex-col gap-3">
            {receipts.map((receipt) => (
              <li key={receipt.id}>
                <ReceiptSummaryCard
                  receipt={receipt}
                  href={`/receipts/${receipt.id}`}
                  onDelete={() => deleteReceipt.mutate(receipt.id)}
                />
              </li>
            ))}
          </ul>
          {hasNextPage ? (
            <button
              type="button"
              onClick={() => fetchNextPage()}
              disabled={isFetchingNextPage}
              className="self-center rounded-control border border-line px-4 py-2 text-sm font-medium text-foreground hover:bg-ink-2/5 disabled:opacity-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-teal"
            >
              {isFetchingNextPage ? 'Loading…' : 'Load more'}
            </button>
          ) : null}
        </div>
      )}
    </AccountShell>
  );
};
