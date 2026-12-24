'use client';

import { useLocale, useTranslations } from 'next-intl';
import { receiptChainsToday, ReceiptTotalKindEnum, receiptTotalKind } from '@smetka/api-client';
import { Popover, PopoverButton, PopoverPanel } from '@headlessui/react';
import { ArrowTrendingDownIcon, BuildingStorefrontIcon, ChevronRightIcon } from '@heroicons/react/20/solid';

import { Link } from '@/i18n/navigation';
import { formatDenars } from '@/utils/helpers/price.helpers';
import { formatPurchaseDay, formatPurchaseTime, TOTAL_LABEL_KEYS } from '@/utils/helpers/receipt.helpers';

import { ReceiptWorthToday } from '@/components/cards/receipt-worth-today/receipt-worth-today.component';
import { ChainMark } from '@/components/indicators/chain-mark/chain-mark.component';

import type { IReceiptSummaryCardProps } from './receipt-summary-card.types';

// one receipt at a glance: the chain's logo, chain, store, date and time,
// the printed total (never changed; the lines' sum is labelled estimated) and how many lines we matched (a bar);
// in a list, under it,
// what it would cost today and a popup with the receipt at every other chain
// (the receipt page's panel). Remove is on the receipt's own page.
export const ReceiptSummaryCard = ({ receipt, href }: IReceiptSummaryCardProps) => {
  const locale = useLocale();
  const t = useTranslations('Account');
  const chain = receipt.chainName ?? t('unknownStore');
  const place = [receipt.chainName, receipt.storeName].filter(Boolean).join(' · ') || t('unknownStore');
  const chainCount = receiptChainsToday(receipt.worthToday).chains.length;
  const totalKind = receiptTotalKind(receipt);
  // a total nobody printed says so
  const isTotalUnread = totalKind === ReceiptTotalKindEnum.Estimated || totalKind === ReceiptTotalKindEnum.Unknown;
  const matchedShare = receipt.lineCount > 0 ? receipt.matchedCount / receipt.lineCount : 0;
  const worth = href ? receipt.worthToday : undefined;

  const body = (
    <div className="flex items-start gap-3">
      <ChainMark logoUrl={receipt.chainLogoUrl} logoOnDark={receipt.chainLogoOnDark} name={receipt.chainName} size="lg" />
      <div className="min-w-0 flex-1">
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <p className="truncate text-base font-semibold text-foreground">{chain}</p>
            {/* on a phone the date has its own line, so a long store name doesn't cut it */}
            <p className="mt-0.5 text-xs text-slate sm:truncate">
              {receipt.storeName ? (
                <>
                  <span className="block truncate sm:inline">{receipt.storeName}</span>
                  <span className="hidden sm:inline"> · </span>
                </>
              ) : null}
              <span className="block sm:inline">
                {formatPurchaseDay(receipt.purchasedAt, locale)}, {formatPurchaseTime(receipt.purchasedAt)}
              </span>
            </p>
          </div>
          <div className="shrink-0 text-right">
            {totalKind === ReceiptTotalKindEnum.Unknown ? null : (
              <p className="text-base font-semibold tabular-nums text-foreground sm:text-lg">{formatDenars(receipt.total, locale)}</p>
            )}
            {isTotalUnread ? <p className="text-xs text-slate">{t(TOTAL_LABEL_KEYS[totalKind])}</p> : null}
          </div>
        </div>
        <div className="mt-2.5 flex flex-wrap items-center gap-x-3 gap-y-1.5 text-xs">
          <span className="flex items-center gap-2 text-ink-2">
            <span aria-hidden className="h-1.5 w-16 overflow-hidden rounded-full bg-background">
              <span className="block h-full rounded-full bg-teal" style={{ width: `${matchedShare * 100}%` }} />
            </span>
            {t('matchedOf', { matched: receipt.matchedCount, total: receipt.lineCount })}
          </span>
          {receipt.usuallyCheaperCount ? (
            <span className="inline-flex items-center gap-1 rounded-chip bg-teal-soft px-1.5 py-0.5 font-medium text-teal">
              <ArrowTrendingDownIcon aria-hidden className="size-3.5 shrink-0" />
              {t('usuallyCheaperCount', { count: receipt.usuallyCheaperCount })}
            </span>
          ) : null}
        </div>
      </div>
      {href ? <ChevronRightIcon aria-hidden className="hidden size-5 shrink-0 self-center text-slate sm:block" /> : null}
    </div>
  );

  const footer =
    worth ? (
      <div className="flex flex-wrap items-center justify-between gap-2 border-t border-line bg-background/60 px-4 py-2">
        <ReceiptWorthToday worth={worth} chainName={receipt.chainName} />
        <span className="ml-auto flex items-center gap-1">
          {chainCount > 0 ? (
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
                <ReceiptWorthToday worth={worth} chainName={receipt.chainName} isDetail />
              </PopoverPanel>
            </Popover>
          ) : null}
        </span>
      </div>
    ) : null;

  return (
    <div className="overflow-hidden rounded-card border border-line bg-surface transition-shadow hover:shadow-lg hover:shadow-ink/5">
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
