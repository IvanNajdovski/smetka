'use client';

import { useLocale, useTranslations } from 'next-intl';
import { ReceiptTotalKindEnum, receiptTotalKind } from '@smetka/api-client';
import { ReceiptParseStatusEnum } from '@smetka/shared-types';
import { CheckIcon } from '@heroicons/react/16/solid';

import { formatDenars } from '@/utils/helpers/price.helpers';
import { formatPurchaseDay } from '@/utils/helpers/receipt.helpers';

import { ChainMark } from '@/components/indicators/chain-mark/chain-mark.component';

import type { IScanSummaryCardProps } from './scan-summary-card.types';

// the scan's Review at a glance: where, when, how much, and whether the
// items add up. How many matched is on the lists under it.
export const ScanSummaryCard = ({ receipt }: IScanSummaryCardProps) => {
  const locale = useLocale();
  const t = useTranslations('Receipts');
  const tAccount = useTranslations('Account');

  const totalKind = receiptTotalKind(receipt);
  const day = formatPurchaseDay(receipt.purchasedAt, locale);
  // the logo says the chain; without one its name does
  const place = [
    receipt.chainName ? (receipt.chainLogoUrl ? undefined : receipt.chainName) : tAccount('unknownStore'),
    receipt.storeName !== receipt.chainName ? receipt.storeName : undefined,
  ].filter(Boolean);

  return (
    <div className="flex items-start gap-3">
      {receipt.chainLogoUrl ? (
        <>
          <ChainMark logoUrl={receipt.chainLogoUrl} logoOnDark={receipt.chainLogoOnDark} name={receipt.chainName} size="lg" />
          <span className="sr-only">{receipt.chainName}</span>
        </>
      ) : null}
      <div className="min-w-0 flex-1">
        <div className="flex items-start justify-between gap-3">
          {/* the day has its own line on a phone, so neither is cut */}
          <p className="min-w-0 text-sm break-words text-slate">
            {place.length > 0 ? (
              <>
                <span className="block sm:inline">{place.join(' · ')}</span>
                <span className="hidden sm:inline"> · </span>
              </>
            ) : null}
            <span className="block sm:inline">{day}</span>
          </p>
          {receipt.parseStatus === ReceiptParseStatusEnum.Ok ? (
            <span className="inline-flex shrink-0 items-center gap-1 rounded-chip bg-teal-soft px-1.5 py-0.5 text-xs font-medium text-teal">
              <CheckIcon aria-hidden className="size-3.5" />
              {t('checked')}
            </span>
          ) : null}
        </div>
        <p className="mt-0.5 flex flex-wrap items-baseline gap-x-2">
          {totalKind === ReceiptTotalKindEnum.Unknown ? null : (
            <span className="text-3xl font-semibold tabular-nums text-foreground">{formatDenars(receipt.total, locale)}</span>
          )}
          <span className="text-sm text-slate">
            {totalKind === ReceiptTotalKindEnum.Estimated ? `${tAccount('totalEstimated')} · ` : ''}
            {t('items', { count: receipt.lines.length })}
          </span>
        </p>
      </div>
    </div>
  );
};
