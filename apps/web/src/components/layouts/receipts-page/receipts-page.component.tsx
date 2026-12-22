'use client';

import { Skeleton } from '@smetka/ui';
import { useLocale, useTranslations } from 'next-intl';
import { Disclosure, DisclosureButton, DisclosurePanel } from '@headlessui/react';
import { ChevronDownIcon } from '@heroicons/react/20/solid';
import { groupReceiptsByMonth } from '@smetka/api-client';
import { DocumentTextIcon } from '@heroicons/react/24/outline';

import { useCostOverTimeQuery, useReceiptsQuery, useSpendingQuery } from '@/api/queries/receipts/receipts.queries';
import { useAuth } from '@/context/auth/useAuth.hook';
import { formatMonth } from '@/utils/helpers/date.helpers';
import { formatDenars } from '@/utils/helpers/price.helpers';
import { purchaseMonth } from '@/utils/helpers/receipt.helpers';

import { ReceiptSummaryCard } from '@/components/cards/receipt-summary-card/receipt-summary-card.component';
import { CostOverTimeChart } from '@/components/charts/cost-over-time-chart/cost-over-time-chart.component';
import { ReceiptWorthToday } from '@/components/cards/receipt-worth-today/receipt-worth-today.component';
import { ScanReceiptButton } from '@/components/buttons/scan-receipt-button/scan-receipt-button.component';
import { AccountShell } from '@/components/layouts/account-shell/account-shell.component';

// /receipts: what all the receipts would cost today (the chart over time
// opens on demand), then everything the user scanned, newest first under its
// month with that month's checked spending, 20 at a time; Scan receipt stays on top
export const ReceiptsPage = () => {
  const locale = useLocale();
  const t = useTranslations('Account');
  const tr = useTranslations('Receipts');
  const { isAuthenticated } = useAuth();
  const spending = useSpendingQuery(isAuthenticated);
  const cost = useCostOverTimeQuery(isAuthenticated);
  const { data, isLoading, isError, hasNextPage, fetchNextPage, isFetchingNextPage } = useReceiptsQuery(isAuthenticated);

  const receipts = data?.pages.flatMap((p) => p.items) ?? [];
  const months = groupReceiptsByMonth(receipts, (r) => purchaseMonth(r.purchasedAt));
  const spentIn = new Map((spending.data?.months ?? []).map((m) => [m.month, m]));

  return (
    <AccountShell
      title={t('receipts')}
      actions={
        isError || receipts.length > 0 ? (
          <div className="ml-auto">
            <ScanReceiptButton />
          </div>
        ) : null
      }
    >
      {isLoading ? (
        <div className="flex flex-col gap-3">
          {[0, 1, 2].map((i) => (
            <Skeleton key={i} className="h-24 rounded-card" />
          ))}
        </div>
      ) : isError ? (
        <p className="text-sm text-danger">{tr('loadFailed')}</p>
      ) : receipts.length === 0 ? (
        <div className="flex flex-col items-center gap-3 rounded-card border border-dashed border-line px-4 py-12 text-center">
          <DocumentTextIcon aria-hidden className="size-10 text-slate" />
          <p className="max-w-sm text-sm text-ink-2">
            {tr('empty')}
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
                <Disclosure as="div" className="mt-4 border-t border-line pt-3">
                  <DisclosureButton className="group flex w-full items-center justify-between gap-2 rounded-control py-1 text-left text-sm font-medium text-teal focus-visible:outline-2 focus-visible:outline-teal">
                    {t('costTitleAll')}
                    <ChevronDownIcon aria-hidden className="size-5 transition-transform group-data-open:rotate-180" />
                  </DisclosureButton>
                  <DisclosurePanel className="pt-3">
                    <CostOverTimeChart data={cost.data} title={t('costTitleAll')} />
                  </DisclosurePanel>
                </Disclosure>
              ) : null}
            </section>
          ) : null}
          {months.map(({ month, data: inMonth }) => {
            const spent = spentIn.get(month);
            return (
              <section key={month} aria-labelledby={`month-${month}`} className="mt-2">
                <div className="mb-2 flex flex-wrap items-baseline justify-between gap-x-3">
                  <h2 id={`month-${month}`} className="text-sm font-semibold text-foreground first-letter:uppercase">
                    {formatMonth(month, locale)}
                  </h2>
                  {/* the server's sum over the whole month's checked receipts, not just the loaded ones */}
                  {spent ? (
                    <p className="text-sm text-slate" title={t('monthSpentHint')}>
                      <span className="font-semibold tabular-nums text-foreground">{formatDenars(spent.total, locale)}</span>{' '}
                      · {t('monthReceipts', { count: spent.receiptCount })}
                    </p>
                  ) : null}
                </div>
                <ul className="flex flex-col gap-3">
                  {inMonth.map((receipt) => (
                    <li key={receipt.id}>
                      <ReceiptSummaryCard receipt={receipt} href={`/receipts/${receipt.id}`} />
                    </li>
                  ))}
                </ul>
              </section>
            );
          })}
          {hasNextPage ? (
            <button
              type="button"
              onClick={() => fetchNextPage()}
              disabled={isFetchingNextPage}
              className="self-center rounded-control border border-line px-4 py-2 text-sm font-medium text-foreground hover:bg-ink-2/5 disabled:opacity-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-teal"
            >
              {isFetchingNextPage ? tr('loading') : tr('loadMore')}
            </button>
          ) : null}
        </div>
      )}
    </AccountShell>
  );
};
