'use client';

import { useLocale, useTranslations } from 'next-intl';
import { ArrowTrendingDownIcon } from '@heroicons/react/20/solid';
import { bestReceiptSaving, ReceiptTotalKindEnum, receiptTotalKind } from '@smetka/api-client';
import { FormBanner, Skeleton } from '@smetka/ui';

import { useRouter } from '@/i18n/navigation';
import { useCostOverTimeQuery, useDeleteReceiptMutation, useReceiptQuery } from '@/api/queries/receipts/receipts.queries';
import { useAuth } from '@/context/auth/useAuth.hook';
import { useModal } from '@/context/modal/useModal.hook';
import { ModalTypeEnum } from '@/context/modal/Modal.context.types';
import { formatDenars } from '@/utils/helpers/price.helpers';
import { formatPurchaseDay, receiptTitle, TOTAL_LABEL_KEYS } from '@/utils/helpers/receipt.helpers';

import { ReceiptListButton } from '@/components/buttons/receipt-list-button/receipt-list-button.component';
import { ReceiptMenu } from '@/components/buttons/receipt-menu/receipt-menu.component';
import { CostOverTimeChart } from '@/components/charts/cost-over-time-chart/cost-over-time-chart.component';
import { ReceiptWorthToday } from '@/components/cards/receipt-worth-today/receipt-worth-today.component';
import { ChainMark } from '@/components/indicators/chain-mark/chain-mark.component';
import { AccountShell } from '@/components/layouts/account-shell/account-shell.component';
import { ReceiptLineList } from '@/components/lists/receipt-line-list/receipt-line-list.component';

import type { IReceiptPageProps } from './receipt-page.types';

// /receipts/[id]: one receipt as printed (prices never changed). Header:
// the chain's logo, chain · date, the total (labelled estimated when the
// printed one wasn't read), Add to list and a menu with Remove. Then where
// it's cheaper today, its lines, and last what it costs today at every
// chain and over time.
export const ReceiptPage = ({ receiptId }: IReceiptPageProps) => {
  const router = useRouter();
  const { isAuthenticated } = useAuth();
  const t = useTranslations('Account');
  const locale = useLocale();
  const { data: receipt, isLoading, isError } = useReceiptQuery(receiptId, isAuthenticated);
  const cost = useCostOverTimeQuery(isAuthenticated, receiptId);
  const remove = useDeleteReceiptMutation();
  const { openModal } = useModal();

  const askRemove = () =>
    openModal(ModalTypeEnum.Confirm, {
      title: t('receiptRemoveTitle'),
      text: t('receiptRemoveTextShort'),
      confirmLabel: t('receiptRemove'),
      cancelLabel: t('cancel'),
      isDanger: true,
      onConfirm: () => remove.mutateAsync(receiptId).then(() => router.push('/receipts')),
    });

  const totalKind = receipt ? receiptTotalKind(receipt) : ReceiptTotalKindEnum.Unknown;
  const isTotalUnread = totalKind === ReceiptTotalKindEnum.Estimated || totalKind === ReceiptTotalKindEnum.Unknown;
  const saving = bestReceiptSaving(receipt?.worthToday);

  return (
    <AccountShell
      title={receipt ? receiptTitle(receipt, locale, t('unknownStore')) : t('receiptTitle')}
      icon={receipt ? <ChainMark logoUrl={receipt.chainLogoUrl} logoOnDark={receipt.chainLogoOnDark} name={receipt.chainName} size="xl" /> : null}
      description={receipt ? [receipt.storeName, t('matchedOf', { matched: receipt.matchedCount, total: receipt.lineCount })].filter(Boolean).join(' · ') : undefined}
      back={{ href: '/receipts', label: t('receipts') }}
      actions={
        receipt ? (
          <div className="flex w-full flex-wrap items-end justify-between gap-x-5 gap-y-3 sm:w-auto">
            <div className="sm:text-right">
              <p className="text-xs text-slate">{t(TOTAL_LABEL_KEYS[totalKind])}</p>
              {totalKind === ReceiptTotalKindEnum.Unknown ? null : (
                <p className="text-2xl font-semibold tabular-nums text-foreground sm:text-3xl">{formatDenars(receipt.total, locale)}</p>
              )}
            </div>
            <ReceiptListButton
              receipt={receipt}
              newListName={`${receipt.chainName ?? t('receiptTitle')} · ${formatPurchaseDay(receipt.purchasedAt, locale)}`}
            >
              <ReceiptMenu isBusy={remove.isPending} onRemove={askRemove} />
            </ReceiptListButton>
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
          {isTotalUnread ? <p className="text-sm text-slate">{t('totalUnreadHint')}</p> : null}
          {saving ? (
            <div className="flex gap-3 rounded-card border border-teal/30 bg-teal-soft/60 p-3 text-sm">
              <ChainMark logoUrl={saving.logoUrl} logoOnDark={saving.logoOnDark} name={saving.name} size="sm" />
              <div>
                <p className="font-medium text-foreground">
                  {t('savingToday', {
                    amount: formatDenars(saving.saving, locale),
                    store: saving.name,
                    own: receipt.chainName ?? '',
                  })}
                </p>
                <p className="mt-0.5 text-xs text-ink-2">
                  {t('savingBasis', { compared: saving.compared, total: receipt.worthToday?.matchedLines ?? saving.compared })}
                </p>
              </div>
            </div>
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
          {receipt.worthToday && totalKind !== ReceiptTotalKindEnum.Unknown ? (
            <section className="rounded-card border border-line bg-background p-3 sm:p-4">
              <h2 className="mb-3 text-sm font-semibold text-foreground">{t('worthTodayTitle')}</h2>
              <ReceiptWorthToday worth={receipt.worthToday} chainName={receipt.chainName} paidLabel={t(TOTAL_LABEL_KEYS[totalKind])} isDetail />
            </section>
          ) : null}
          {cost.data && cost.data.weeks.length > 1 ? (
            <section className="rounded-card border border-line bg-background p-3 sm:p-4">
              <CostOverTimeChart data={cost.data} title={t('costTitleOne')} />
            </section>
          ) : null}
        </div>
      )}
    </AccountShell>
  );
};
