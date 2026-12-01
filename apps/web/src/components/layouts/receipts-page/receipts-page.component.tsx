'use client';

import { Skeleton } from '@smetka/ui';
import { DocumentTextIcon } from '@heroicons/react/24/outline';

import { useReceiptsQuery } from '@/api/queries/receipts/receipts.queries';
import { useAuth } from '@/context/auth/useAuth.hook';

import { ReceiptSummaryCard } from '@/components/cards/receipt-summary-card/receipt-summary-card.component';
import { ScanReceiptButton } from '@/components/buttons/scan-receipt-button/scan-receipt-button.component';
import { AccountShell } from '@/components/layouts/account-shell/account-shell.component';

// /receipts: everything the user scanned, newest first, 20 at a time
export const ReceiptsPage = () => {
  const { isAuthenticated } = useAuth();
  const { data, isLoading, isError, hasNextPage, fetchNextPage, isFetchingNextPage } = useReceiptsQuery(isAuthenticated);

  const receipts = data?.pages.flatMap((p) => p.items) ?? [];

  return (
    <AccountShell
      title="Receipts"
      description="Every receipt you scanned, with what we matched on it."
      actions={<ScanReceiptButton />}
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
          <ul className="flex flex-col gap-3">
            {receipts.map((receipt) => (
              <li key={receipt.id}>
                <ReceiptSummaryCard receipt={receipt} href={`/receipts/${receipt.id}`} />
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
