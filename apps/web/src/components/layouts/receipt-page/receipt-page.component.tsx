'use client';

import { useState } from 'react';
import { FormBanner, Skeleton } from '@smetka/ui';
import { ReceiptParseStatusEnum } from '@smetka/shared-types';

import { useRouter } from '@/i18n/navigation';
import { useDeleteReceiptMutation, useReceiptQuery } from '@/api/queries/receipts/receipts.queries';
import { useAuth } from '@/context/auth/useAuth.hook';

import { ReceiptSummaryCard } from '@/components/cards/receipt-summary-card/receipt-summary-card.component';
import { AccountShell } from '@/components/layouts/account-shell/account-shell.component';
import { ReceiptLineList } from '@/components/lists/receipt-line-list/receipt-line-list.component';

import type { IReceiptPageProps } from './receipt-page.types';

// /receipts/[id]: one receipt's lines, matched and not, and "Delete
// receipt" (asks once more) for a wrong scan
export const ReceiptPage = ({ receiptId }: IReceiptPageProps) => {
  const router = useRouter();
  const { isAuthenticated } = useAuth();
  const { data: receipt, isLoading, isError } = useReceiptQuery(receiptId, isAuthenticated);
  const remove = useDeleteReceiptMutation();
  const [isConfirming, setIsConfirming] = useState(false);

  const deleteActions = isConfirming ? (
    <div className="flex items-center gap-2">
      <span className="text-sm text-ink-2">Delete this receipt?</span>
      <button
        type="button"
        disabled={remove.isPending}
        onClick={() => remove.mutate(receiptId, { onSuccess: () => router.push('/receipts') })}
        className="rounded-control bg-danger px-3 py-1.5 text-sm font-medium text-paper hover:opacity-90 disabled:opacity-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-teal"
      >
        Delete
      </button>
      <button
        type="button"
        onClick={() => setIsConfirming(false)}
        className="rounded-control px-3 py-1.5 text-sm text-slate hover:text-foreground focus-visible:outline-2 focus-visible:outline-teal"
      >
        Cancel
      </button>
    </div>
  ) : (
    <button
      type="button"
      onClick={() => setIsConfirming(true)}
      className="rounded-control border border-line px-3 py-1.5 text-sm font-medium text-danger hover:bg-danger-soft focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-teal"
    >
      Delete receipt
    </button>
  );

  return (
    <AccountShell title="Receipt" back={{ href: '/receipts', label: 'Receipts' }} actions={receipt ? deleteActions : null}>
      {isLoading ? (
        <Skeleton className="h-96 rounded-card" />
      ) : isError || !receipt ? (
        <p className="text-sm text-slate">This receipt doesn&apos;t exist, or it isn&apos;t yours.</p>
      ) : (
        <div className="flex max-w-3xl flex-col gap-6">
          {remove.isError ? <FormBanner tone="error">The receipt couldn&apos;t be deleted. Try again.</FormBanner> : null}
          <ReceiptSummaryCard receipt={receipt} />
          {receipt.parseStatus !== ReceiptParseStatusEnum.Ok ? (
            <FormBanner tone="error">
              The lines didn&apos;t add up to the receipt&apos;s total, so it isn&apos;t counted in your spending. Scan it
              again; the new scan replaces this one.
            </FormBanner>
          ) : null}
          <ReceiptLineList receipt={receipt} />
        </div>
      )}
    </AccountShell>
  );
};
