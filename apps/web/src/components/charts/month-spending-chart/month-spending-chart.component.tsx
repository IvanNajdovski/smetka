'use client';

import { useState } from 'react';
import { useLocale, useTranslations } from 'next-intl';
import { spendingColumns } from '@smetka/api-client';

import { formatMonth, formatShortMonth } from '@/utils/helpers/date.helpers';
import { formatDenars } from '@/utils/helpers/price.helpers';
import { purchaseMonth } from '@/utils/helpers/receipt.helpers';

import type { IMonthSpendingChartProps } from './month-spending-chart.types';

// this month's spending in large against the month before, over a column per
// month; a picked column shows its own figures there. Changes stay neutral:
// spending more isn't a price rise (that is charts/cost-over-time-chart)
export const MonthSpendingChart = ({ months }: IMonthSpendingChartProps) => {
  const t = useTranslations('Account');
  const locale = useLocale();

  const [current] = useState(() => purchaseMonth(new Date().toISOString()));
  const [picked, setPicked] = useState<string>();
  const columns = spendingColumns(months, current);
  const index = Math.max(0, columns.findIndex((c) => c.month === (picked ?? current)));
  const shown = columns[index];

  const changeText = () => {
    if (shown.previousTotal === undefined) return null;
    // a month left of the chart has no column of its own
    const [year, number] = shown.month.split('-').map(Number);
    const before = columns[index - 1]?.month ?? (number === 1 ? `${year - 1}-12` : `${year}-${String(number - 1).padStart(2, '0')}`);
    const than = { month: formatMonth(before, locale), amount: formatDenars(shown.previousTotal, locale) };
    if (!shown.changePct) return t('spentSameAs', than);
    return t(shown.changePct > 0 ? 'spentMoreThan' : 'spentLessThan', { ...than, pct: Math.abs(shown.changePct) });
  };
  const change = changeText();

  return (
    <section aria-label={t('spentTitle')} className="flex flex-col gap-4 rounded-card border border-line bg-surface p-4 sm:flex-row sm:items-end sm:justify-between sm:gap-8">
      <div aria-live="polite">
        <h2 className="text-sm text-slate first-letter:uppercase">
          {shown.month === current ? t('spentSoFar', { month: formatMonth(shown.month, locale) }) : formatMonth(shown.month, locale)}
        </h2>
        <p className="mt-1 text-3xl font-semibold tabular-nums text-foreground">{formatDenars(shown.total, locale)}</p>
        <p className="mt-1 text-sm text-slate">
          {t('monthReceipts', { count: shown.receiptCount })}
          {change ? ` · ${change}` : ''}
        </p>
      </div>
      {columns.length > 1 ? (
        <div role="group" aria-label={t('spentByMonth')} className="flex w-full max-w-md gap-1">
          {columns.map((column) => {
            const isShown = column.month === shown.month;
            return (
              <button
                key={column.month}
                type="button"
                aria-pressed={isShown}
                aria-label={`${formatMonth(column.month, locale)}: ${formatDenars(column.total, locale)}`}
                title={`${formatMonth(column.month, locale)}: ${formatDenars(column.total, locale)}`}
                onClick={() => setPicked(column.month)}
                className="group flex min-w-0 flex-1 flex-col items-center gap-1 rounded-control focus-visible:outline-2 focus-visible:outline-teal"
              >
                <span aria-hidden className="flex h-24 w-full items-end justify-center border-b border-line">
                  <span
                    className={`w-full max-w-6 rounded-t ${isShown ? 'bg-teal' : 'bg-teal/40 group-hover:bg-teal/60'}`}
                    style={{ height: column.total > 0 ? `max(3px, ${column.share * 100}%)` : 0 }}
                  />
                </span>
                <span aria-hidden className={`text-[10px] ${isShown ? 'font-semibold text-foreground' : 'text-slate'}`}>
                  {formatShortMonth(`${column.month}-01`, locale)}
                </span>
              </button>
            );
          })}
        </div>
      ) : null}
    </section>
  );
};
