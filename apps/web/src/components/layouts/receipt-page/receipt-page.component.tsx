'use client';

import { useLocale, useTranslations } from 'next-intl';
import { ArrowTrendingDownIcon, TrashIcon } from '@heroicons/react/20/solid';
import { FormBanner, Skeleton } from '@smetka/ui';

import { useRouter } from '@/i18n/navigation';
import { useCostOverTimeQuery, useDeleteReceiptMutation, useReceiptQuery } from '@/api/queries/receipts/receipts.queries';
import { useAuth } from '@/context/auth/useAuth.hook';
import { useModal } from '@/context/modal/useModal.hook';
import { ModalTypeEnum } from '@/context/modal/Modal.context.types';
import { formatDenars } from '@/utils/helpers/price.helpers';
import { receiptTitle } from '@/utils/helpers/receipt.helpers';

import { CostOverTimeChart } from '@/components/charts/cost-over-time-chart/cost-over-time-chart.component';
import { ReceiptWorthToday } from '@/components/cards/receipt-worth-today/receipt-worth-today.component';
import { ChainMark } from '@/components/indicators/chain-mark/chain-mark.component';
import { AccountShell } from '@/components/layouts/account-shell/account-shell.component';
import { ReceiptLineList } from '@/components/lists/receipt-line-list/receipt-line-list.component';

import type { IReceiptPageProps } from './receipt-page.types';

// /receipts/[id]: one receipt as printed (prices never changed): the
// chain's logo, chain · date as the title, store and matched count under it,
// the printed total beside them, what it costs today at its chain and elsewhere,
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
      className="inline-flex items-center gap-1.5 rounded-control border border-danger/40 bg-surface px-3 py-1.5 text-sm font-medium text-danger hover:bg-danger-soft disabled:opacity-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-danger"
    >
      <TrashIcon aria-hidden className="size-4" />
      {t('receiptRemove')}
    </button>
  );

  return (
    <AccountShell
      title={receipt ? receiptTitle(receipt, locale, t('unknownStore')) : t('receiptTitle')}
      icon={receipt ? <ChainMark logoUrl={receipt.chainLogoUrl} logoOnDark={receipt.chainLogoOnDark} name={receipt.chainName} size="xl" /> : null}
      description={receipt ? [receipt.storeName, t('matchedOf', { matched: receipt.matchedCount, total: receipt.lineCount })].filter(Boolean).join(' · ') : undefined}
      back={{ href: '/receipts', label: t('receipts') }}
      actions={
        receipt ? (
          <div className="flex w-full items-end justify-between gap-5 sm:w-auto">
            <div className="sm:text-right">
              <p className="text-xs text-slate">{t('worthPaid')}</p>
              <p className="text-2xl font-semibold tabular-nums text-foreground sm:text-3xl">{formatDenars(receipt.total, locale)}</p>
            </div>
            {deleteActions}
          </div>
        ) : null
      }
    >
      {isLoading ? (
        <Skeleton className="h-96 rounded-card" />
      ) : isError || !receipt ? (
        <p className="text-sm text-slate">{t('receiptNotFound')}</p>
      ) : (
        <div className="flex max-w-3xl flex-col gap-6">
          {remove.isError ? <FormBanner tone="error">{t('receiptDeleteFailed')}</FormBanner> : null}
          {receipt.worthToday ? (
            <section className="rounded-card border border-line bg-background p-3 sm:p-4">
              <h2 className="mb-3 text-sm font-semibold text-foreground">{t('worthTodayTitle')}</h2>
              <ReceiptWorthToday worth={receipt.worthToday} chainName={receipt.chainName} isDetail />
            </section>
          ) : null}
          {cost.data && cost.data.weeks.length > 1 ? (
            <section className="rounded-card border border-line bg-background p-3 sm:p-4">
              <CostOverTimeChart data={cost.data} title={t('costTitleOne')} />
            </section>
          ) : null}
          {receipt.usuallyCheaperCount ? (
            <div className="flex gap-3 rounded-card border border-teal/30 bg-teal-soft/60 p-3 text-sm">
              <ArrowTrendingDownIcon aria-hidden className="mt-0.5 size-5 shrink-0 text-teal" />
              <div>
                <p className="font-medium text-foreground">{t('usuallyCheaperCount', { count: receipt.usuallyCheaperCount })}</p>
                <p className="mt-0.5 text-xs text-ink-2">{t('usuallyCheaperHint')}</p>
              </div>
            </div>
          ) : null}
          <ReceiptLineList receipt={receipt} />
        </div>
      )}
    </AccountShell>
  );
};
