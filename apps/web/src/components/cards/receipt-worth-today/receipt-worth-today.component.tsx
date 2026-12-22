'use client';

import { useLocale, useTranslations } from 'next-intl';
import { receiptChainsToday } from '@smetka/api-client';
import { ArrowTrendingDownIcon, ArrowTrendingUpIcon } from '@heroicons/react/20/solid';

import { formatDenars } from '@/utils/helpers/price.helpers';
import { formatShortDay } from '@/utils/helpers/date.helpers';

import { ChainMark } from '@/components/indicators/chain-mark/chain-mark.component';

import type { IReceiptWorthTodayProps } from './receipt-worth-today.types';

const round = (n: number) => Math.round(n * 100) / 100;

// what a receipt (or all of them) would cost today at the same chain, with
// the change from what was paid (amber up, green down), and (one receipt)
// the whole receipt at every other chain, as bars against the receipt's own
// chain today (receiptChainsToday).
// Products with no price today count at what was paid, so every total
// covers the whole receipt. Three sizes: a card's footer line, a receipt
// page's panel (isDetail) and the all-receipts summary (isSummary).
export const ReceiptWorthToday = ({ worth, chainName, isSummary, isDetail, paidLabel }: IReceiptWorthTodayProps) => {
  const t = useTranslations('Account');
  const locale = useLocale();
  const diff = round(worth.atChain - worth.paid);
  const share = worth.paid > 0 ? (diff / worth.paid) * 100 : 0;
  const pct = `${share > 0 ? '+' : ''}${share.toLocaleString(locale, { maximumFractionDigits: 1 })}%`;
  const tone = diff > 0 ? 'bg-amber-soft text-foreground' : diff < 0 ? 'bg-teal-soft text-teal' : 'bg-background text-slate';
  const Icon = diff >= 0 ? ArrowTrendingUpIcon : ArrowTrendingDownIcon;
  const day = formatShortDay(worth.day, locale);
  const { base, isAgainstPaid, chains } = receiptChainsToday(worth);
  const pill = (
    <span className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-xs font-medium tabular-nums ${tone}`}>
      <Icon aria-hidden className="size-3.5" />
      {diff === 0 ? t('worthSame') : `${diff > 0 ? '+' : '−'}${formatDenars(Math.abs(diff), locale)} · ${pct}`}
    </span>
  );
  const versus = (total: number) => {
    const d = round(total - base);
    return d === 0 ? t('worthSame') : `${d > 0 ? '+' : '−'}${formatDenars(Math.abs(d), locale)}`;
  };

  if (worth.atChainLines === 0 && worth.cheapestLines === 0) {
    return <p className="text-xs text-slate">{t('worthNoPrices')}</p>;
  }

  if (isSummary || isDetail) {
    // bars share one scale: the largest of what they're compared with and
    // every total
    const scale = Math.max(base, ...chains.map((c) => c.total)) || 1;
    const baseAt = `${(base / scale) * 100}%`;
    return (
      <div className="flex flex-col gap-5">
        <div className="grid grid-cols-2 gap-2 sm:gap-3">
          <div className="rounded-control border border-line bg-surface p-2.5 sm:p-3">
            <p className="text-xs text-slate">{paidLabel ?? t('worthPaid')}</p>
            <p className="mt-1 text-lg font-semibold tabular-nums sm:text-2xl">{formatDenars(worth.paid, locale)}</p>
          </div>
          <div className="rounded-control border border-line bg-surface p-2.5 sm:p-3">
            <p className="text-xs text-slate">
              {chainName ? t('worthTodayAtDay', { store: chainName, day }) : t('worthTodaySame', { day })}
            </p>
            <p className="mt-1 text-lg font-semibold tabular-nums sm:text-2xl">{formatDenars(worth.atChain, locale)}</p>
            <p className="mt-1.5">{pill}</p>
          </div>
        </div>

        {isDetail && chains.length > 0 ? (
          <div>
            <div className="flex flex-col gap-0.5 sm:flex-row sm:items-baseline sm:justify-between sm:gap-3">
              <p className="text-sm font-semibold text-foreground">{t('worthOtherChains')}</p>
              <p className="flex shrink-0 items-center gap-1.5 text-xs text-slate">
                <span aria-hidden className="h-3 w-0.5 rounded-full bg-ink-2/60" />
                {isAgainstPaid ? t('worthPaidMark') : t('worthTodayMark', { store: chainName ?? '' })}
              </p>
            </div>
            <ul className="mt-2 flex flex-col gap-3">
              {chains.map((chain) => {
                const isCheaper = chain.total < base;
                return (
                  <li key={chain.chainId} className="flex items-center gap-3">
                    <ChainMark logoUrl={chain.logoUrl} logoOnDark={chain.logoOnDark} name={chain.name} size="sm" />
                    <div className="min-w-0 flex-1">
                      <div className="flex items-baseline justify-between gap-2 text-sm">
                        <span className="min-w-0 font-medium text-foreground">
                          <span className="block truncate sm:inline">{chain.name}</span>
                          <span className="block text-xs font-normal text-slate sm:ml-2 sm:inline">
                            {t('worthChainFound', {
                              found: isAgainstPaid ? chain.found : chain.compared,
                              total: worth.matchedLines ?? chain.found,
                            })}
                          </span>
                        </span>
                        <span className="shrink-0 tabular-nums">
                          <span className="font-semibold text-foreground">{formatDenars(chain.total, locale)}</span>
                          <span className={`ml-2 text-xs ${isCheaper ? 'text-teal' : 'text-slate'}`}>{versus(chain.total)}</span>
                        </span>
                      </div>
                      <div className="relative mt-1.5 h-1.5 rounded-full bg-background">
                        <div
                          className={`h-full rounded-full ${isCheaper ? 'bg-teal' : 'bg-ink-2/25'}`}
                          style={{ width: `${(chain.total / scale) * 100}%` }}
                        />
                        <span aria-hidden className="absolute -top-1 h-3.5 w-0.5 rounded-full bg-ink-2/60" style={{ left: baseAt }} />
                      </div>
                    </div>
                  </li>
                );
              })}
            </ul>
          </div>
        ) : null}

        <p className="text-xs leading-relaxed text-slate">
          {diff > 0
            ? t('worthSummaryUp', { amount: formatDenars(diff, locale), pct })
            : diff < 0
              ? t('worthSummaryDown', { amount: formatDenars(-diff, locale), pct })
              : t('worthSummarySame')}{' '}
          {t('worthMissingNote')}
          {isDetail && chains.length > 0 && !isAgainstPaid ? ` ${t('worthChainsNote', { store: chainName ?? '' })}` : null}
        </p>
      </div>
    );
  }

  // a card's footer: today at the chain and the change (other chains are in
  // the card's popup)
  return (
    <div className="flex flex-wrap items-center gap-x-2 gap-y-1.5 text-xs">
      <span className="text-slate">
        {chainName ? t('worthTodayAt', { store: chainName }) : t('worthTodayLabel')}{' '}
        <span className="font-semibold text-foreground tabular-nums">{formatDenars(worth.atChain, locale)}</span>
      </span>
      {pill}
    </div>
  );
};
