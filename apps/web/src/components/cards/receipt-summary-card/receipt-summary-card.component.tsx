'use client';

import { useLocale, useTranslations } from 'next-intl';
import { Popover, PopoverButton, PopoverPanel } from '@headlessui/react';
import { BuildingStorefrontIcon, ChevronRightIcon, ExclamationTriangleIcon, TrashIcon } from '@heroicons/react/20/solid';
import { ReceiptParseStatusEnum } from '@smetka/shared-types';

import { Link } from '@/i18n/navigation';
import { useModal } from '@/context/modal/useModal.hook';
import { ModalTypeEnum } from '@/context/modal/Modal.context.types';
import { formatDenars } from '@/utils/helpers/price.helpers';
import { formatPurchaseDay, formatPurchaseTime } from '@/utils/helpers/receipt.helpers';

import { ReceiptWorthToday } from '@/components/cards/receipt-worth-today/receipt-worth-today.component';

import type { IReceiptSummaryCardProps } from './receipt-summary-card.types';

// one receipt at a glance: chain · store · date and time, the printed total
// (never changed), how many lines we matched, and a mismatch flag when its
// lines don't add up to that total; in a list, under it, what it would cost
// today, a popup with the receipt at every other chain (the receipt page's
// panel) and Remove (red, asks first)
export const ReceiptSummaryCard = ({ receipt, href, onDelete }: IReceiptSummaryCardProps) => {
  const locale = useLocale();
  const t = useTranslations('Account');
  const { openModal } = useModal();
  const place = [receipt.chainName, receipt.storeName].filter(Boolean).join(' · ') || t('unknownStore');
  const chainCount = receipt.worthToday?.chains?.length ?? 0;
  const isOk = receipt.parseStatus === ReceiptParseStatusEnum.Ok;

  const body = (
    <div className="flex items-center gap-3">
      <div className="min-w-0 flex-1">
        <p className="text-sm font-semibold text-foreground">
          {place}
          <span className="font-normal text-slate">
            {' · '}
            {formatPurchaseDay(receipt.purchasedAt, locale)}, {formatPurchaseTime(receipt.purchasedAt)}
          </span>
        </p>
        <p className="mt-1.5 flex flex-wrap items-center gap-2 text-xs">
          <span className="text-ink-2">
            {t('matchedOf', { matched: receipt.matchedCount, total: receipt.lineCount })}
          </span>
          {!isOk ? (
            <span className="inline-flex items-center gap-1 rounded-chip bg-amber-soft px-1.5 py-0.5 font-medium text-foreground">
              <ExclamationTriangleIcon aria-hidden className="size-3.5 text-amber" />
              {t('receiptMismatch')}
            </span>
          ) : null}
        </p>
      </div>
      <p className="shrink-0 text-base font-semibold tabular-nums text-foreground">
        {formatDenars(receipt.total, locale)}
      </p>
      {href ? <ChevronRightIcon aria-hidden className="size-5 shrink-0 text-slate" /> : null}
    </div>
  );

  const footer =
    (receipt.worthToday && href) || onDelete ? (
      <div className="flex flex-wrap items-center justify-between gap-2 border-t border-line px-4 py-2">
        {receipt.worthToday && href ? <ReceiptWorthToday worth={receipt.worthToday} chainName={receipt.chainName} /> : null}
        <span className="ml-auto flex items-center gap-1">
        {receipt.worthToday && href && chainCount > 0 ? (
          <Popover className="relative">
            <PopoverButton className="inline-flex items-center gap-1 rounded-control px-2 py-1 text-xs font-medium text-teal hover:bg-teal-soft focus-visible:outline-2 focus-visible:outline-teal data-open:bg-teal-soft">
              <BuildingStorefrontIcon aria-hidden className="size-3.5" />
              {t('worthCompareChains', { count: chainCount })}
            </PopoverButton>
            <PopoverPanel
              anchor={{ to: 'bottom end', gap: 6, padding: 16 }}
              transition
              className="z-50 w-[min(34rem,calc(100vw-2rem))] rounded-card border border-line bg-surface p-4 shadow-xl transition duration-150 data-closed:opacity-0"
            >
              <p className="mb-3 text-sm font-semibold text-foreground">
                {t('worthTodayTitle')} · {place}
              </p>
              <ReceiptWorthToday worth={receipt.worthToday} chainName={receipt.chainName} isDetail />
            </PopoverPanel>
          </Popover>
        ) : null}
        {onDelete ? (
          <button
            type="button"
            onClick={() =>
              openModal(ModalTypeEnum.Confirm, {
                title: t('receiptRemoveTitle'),
                text: t('receiptRemoveText', { place, day: formatPurchaseDay(receipt.purchasedAt, locale) }),
                confirmLabel: t('receiptRemove'),
                cancelLabel: t('cancel'),
                isDanger: true,
                onConfirm: onDelete,
              })
            }
            className="inline-flex items-center gap-1 rounded-control px-2 py-1 text-xs font-medium text-danger hover:bg-danger-soft focus-visible:outline-2 focus-visible:outline-danger"
          >
            <TrashIcon aria-hidden className="size-3.5" />
            {t('receiptRemove')}
          </button>
        ) : null}
        </span>
      </div>
    ) : null;

  return (
    <div className="overflow-hidden rounded-card border border-line bg-surface transition-colors hover:border-ink-2/40">
      {href ? (
        <Link
          href={href}
          className="block p-4 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-teal"
        >
          {body}
        </Link>
      ) : (
        <div className="p-4">{body}</div>
      )}
      {footer}
    </div>
  );
};
