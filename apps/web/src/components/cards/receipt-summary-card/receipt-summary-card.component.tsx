'use client';

import { useLocale } from 'next-intl';
import { ChevronRightIcon } from '@heroicons/react/20/solid';
import { ReceiptParseStatusEnum } from '@smetka/shared-types';

import { Link } from '@/i18n/navigation';
import { formatDenars } from '@/utils/helpers/price.helpers';
import { formatPurchaseDay, formatPurchaseTime } from '@/utils/helpers/receipt.helpers';

import type { IReceiptSummaryCardProps } from './receipt-summary-card.types';

// one receipt at a glance: where and when, the total, how many lines we
// matched, and "Retake" when its total didn't add up
export const ReceiptSummaryCard = ({ receipt, href }: IReceiptSummaryCardProps) => {
  const locale = useLocale();
  const place = [receipt.chainName, receipt.storeName].filter(Boolean).join(' · ') || 'Unknown store';
  const isOk = receipt.parseStatus === ReceiptParseStatusEnum.Ok;

  const body = (
    <div className="flex items-center gap-3">
      <div className="min-w-0 flex-1">
        <p className="truncate text-sm font-semibold text-foreground">{place}</p>
        <p className="mt-0.5 text-xs text-slate">
          {formatPurchaseDay(receipt.purchasedAt, locale)}, {formatPurchaseTime(receipt.purchasedAt)}
        </p>
        <p className="mt-1.5 flex flex-wrap items-center gap-2 text-xs">
          <span className="text-ink-2">
            {receipt.matchedCount} of {receipt.lineCount} matched
          </span>
          {!isOk ? (
            <span className="rounded-chip bg-danger-soft px-1.5 py-0.5 font-medium text-danger">Retake</span>
          ) : null}
        </p>
      </div>
      <p className="shrink-0 text-base font-semibold tabular-nums text-foreground">
        {formatDenars(receipt.total, locale)}
      </p>
      {href ? <ChevronRightIcon aria-hidden className="size-5 shrink-0 text-slate" /> : null}
    </div>
  );

  return href ? (
    <Link
      href={href}
      className="block rounded-card border border-line bg-surface p-4 transition-colors hover:border-ink-2/40 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-teal"
    >
      {body}
    </Link>
  ) : (
    <div className="rounded-card border border-line bg-surface p-4">{body}</div>
  );
};
