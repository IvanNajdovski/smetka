'use client';

import { useLocale, useTranslations } from 'next-intl';
import { ExclamationTriangleIcon, TrashIcon } from '@heroicons/react/20/solid';
import { FormBanner, Skeleton } from '@smetka/ui';
import { ReceiptParseStatusEnum } from '@smetka/shared-types';

import { useRouter } from '@/i18n/navigation';
import { useCostOverTimeQuery, useDeleteReceiptMutation, useReceiptQuery } from '@/api/queries/receipts/receipts.queries';
import { useAuth } from '@/context/auth/useAuth.hook';
import { useModal } from '@/context/modal/useModal.hook';
import { ModalTypeEnum } from '@/context/modal/Modal.context.types';
import { formatDenars } from '@/utils/helpers/price.helpers';
import { receiptTitle } from '@/utils/helpers/receipt.helpers';

import { CostOverTimeChart } from '@/components/charts/cost-over-time-chart/cost-over-time-chart.component';
import { ReceiptWorthToday } from '@/components/cards/receipt-worth-today/receipt-worth-today.component';
import { ReceiptSummaryCard } from '@/components/cards/receipt-summary-card/receipt-summary-card.component';
import { AccountShell } from '@/components/layouts/account-shell/account-shell.component';
import { ReceiptLineList } from '@/components/lists/receipt-line-list/receipt-line-list.component';

import type { IReceiptPageProps } from './receipt-page.types';

// /receipts/[id]: one receipt as printed (prices never changed; a flag when
// its lines don't add up), what it costs today at its chain and elsewhere,
// over time, its lines, and Delete (red, asks first)
export const ReceiptPage = ({ receiptId }: IReceiptPageProps) => {
  const router = useRouter();
  const { isAuthenticated } = useAuth();
  const t = useTranslations('Account');
  const locale = useLocale();
  const { data: receipt, isLoading, isError } = useReceiptQuery(receiptId, isAuthenticated);
  const cost = useCostOverTimeQuery(isAuthenticated, receiptId);
  const remove = useDeleteReceiptMutation();
  const { openModal } = useModal();
  const linesTotal = receipt ? Math.round(receipt.lines.reduce((sum, l) => sum + l.lineTotal, 0) * 100) / 100 : 0;

  const deleteActions = (
    <button
      type="button"
      disabled={remove.isPending}
      onClick={() =>
        openModal(ModalTypeEnum.Confirm, {
          title: t('receiptRemoveTitle'),
          text: t('receiptRemoveTextShort'),
          confirmLabel: t('receiptRemove'),
          cancelLabel: t('cancel'),
          isDanger: true,
          onConfirm: () => remove.mutateAsync(receiptId).then(() => router.push('/receipts')),
        })
      }
      className="inline-flex items-center gap-1.5 rounded-control bg-danger px-3 py-2 text-sm font-medium text-paper hover:opacity-90 disabled:opacity-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-danger"
    >
      <TrashIcon aria-hidden className="size-4" />
      {t('receiptRemove')}
    </button>
  );

  return (
    <AccountShell title={receipt ? receiptTitle(receipt, locale, t('unknownStore')) : t('receiptTitle')} back={{ href: '/receipts', label: 'Receipts' }} actions={receipt ? deleteActions : null}>
      {isLoading ? (
        <Skeleton className="h-96 rounded-card" />
      ) : isError || !receipt ? (
        <p className="text-sm text-slate">This receipt doesn&apos;t exist, or it isn&apos;t yours.</p>
      ) : (
        <div className="flex max-w-3xl flex-col gap-6">
          {remove.isError ? <FormBanner tone="error">The receipt couldn&apos;t be deleted. Try again.</FormBanner> : null}
          <ReceiptSummaryCard receipt={receipt} />
          {receipt.parseStatus !== ReceiptParseStatusEnum.Ok ? (
            <div className="flex gap-3 rounded-card border border-amber/50 bg-amber-soft/60 p-3 text-sm">
              <ExclamationTriangleIcon aria-hidden className="mt-0.5 size-5 shrink-0 text-amber" />
              <p className="text-foreground">
                {t('receiptMismatchText', {
                  lines: formatDenars(linesTotal, locale),
                  total: formatDenars(receipt.total, locale),
                  gap: formatDenars(Math.abs(Math.round((receipt.total - linesTotal) * 100) / 100), locale),
                })}
              </p>
            </div>
          ) : null}
          {receipt.worthToday ? (
            <section className="rounded-card border border-line bg-background p-4">
              <h2 className="mb-3 text-sm font-semibold text-foreground">{t('worthTodayTitle')}</h2>
              <ReceiptWorthToday worth={receipt.worthToday} chainName={receipt.chainName} isDetail />
            </section>
          ) : null}
          {cost.data && cost.data.weeks.length > 1 ? (
            <section className="rounded-card border border-line bg-background p-4">
              <CostOverTimeChart data={cost.data} title={t('costTitleOne')} />
            </section>
          ) : null}
          <ReceiptLineList receipt={receipt} />
        </div>
      )}
    </AccountShell>
  );
};
