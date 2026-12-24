'use client';

import { useLocale, useTranslations } from 'next-intl';
import { bestReceiptSaving, FOLLOW_ALL, ReceiptTotalKindEnum, receiptTotalKind, scanReview } from '@smetka/api-client';
import { ReceiptParseStatusEnum } from '@smetka/shared-types';
import { CheckIcon } from '@heroicons/react/24/outline';

import { Link } from '@/i18n/navigation';
import { formatDenars } from '@/utils/helpers/price.helpers';

import type { IScanSavedCardProps } from './scan-saved-card.types';

// after Save: what the scan gave. A saving shows only when another chain's
// prices today support one (bestReceiptSaving), with what it compares.
export const ScanSavedCard = ({ receipt, addedCount, onOpenMine }: IScanSavedCardProps) => {
  const t = useTranslations('Receipts');
  const locale = useLocale();

  const saving = bestReceiptSaving(receipt?.worthToday);
  const { productCount } = scanReview(receipt, FOLLOW_ALL);

  return (
    <div role="status" className="flex flex-col items-center gap-5 py-4 text-center">
      <span className="grid size-14 place-items-center rounded-full bg-teal-soft text-teal">
        <CheckIcon aria-hidden className="size-7" />
      </span>
      <div>
        <p className="text-lg font-semibold text-foreground">{t('savedTitle')}</p>
        {receipt && receiptTotalKind(receipt) !== ReceiptTotalKindEnum.Unknown ? (
          <p className="mt-1 text-xl font-semibold tabular-nums text-foreground">{formatDenars(receipt.total, locale)}</p>
        ) : null}
        {receipt && receipt.parseStatus !== ReceiptParseStatusEnum.Ok ? (
          <p className="mt-1 text-sm text-slate">{t('savedNotCounted')}</p>
        ) : null}
      </div>
      <div className="flex flex-col items-center gap-1 text-sm">
        {productCount > 0 ? <p className="text-foreground">{t('savedMatched', { count: productCount })}</p> : null}
        {addedCount > 0 ? (
          <Link
            href="/my-products"
            onClick={onOpenMine}
            className="rounded-control py-1 font-medium text-teal hover:underline focus-visible:outline-2 focus-visible:outline-teal"
          >
            {t('savedAdded', { count: addedCount })} →
          </Link>
        ) : null}
      </div>
      {saving ? (
        <div className="w-full rounded-card border border-teal/30 bg-teal-soft/60 p-4">
          <p className="font-medium text-foreground">
            {t.rich('savedSaving', {
              amount: formatDenars(saving.saving, locale),
              store: saving.name,
              big: (chunks) => <span className="block text-4xl font-bold tabular-nums text-teal">{chunks}</span>,
            })}
          </p>
          <p className="mt-1 text-xs text-ink-2">
            {t('savedSavingBasis', { compared: saving.compared, total: receipt?.worthToday?.matchedLines ?? saving.compared })}
          </p>
        </div>
      ) : null}
    </div>
  );
};
