'use client';

import { useLocale, useTranslations } from 'next-intl';
import { ArrowTrendingDownIcon, ArrowTrendingUpIcon } from '@heroicons/react/20/solid';
import type { IReceiptChainToday } from '@smetka/shared-types';

import { resolveThumbUrl } from '@/utils/helpers/asset-url.helpers';
import { logoPlateClass } from '@/utils/helpers/logo.helpers';
import { formatDenars } from '@/utils/helpers/price.helpers';

import type { IReceiptWorthTodayProps } from './receipt-worth-today.types';

const round = (n: number) => Math.round(n * 100) / 100;

// the chain's mark on its plate
const ChainMark = ({ chain }: { chain: IReceiptChainToday }) => (
  <span className={`flex size-6 shrink-0 items-center justify-center overflow-hidden rounded-full ${logoPlateClass(chain.logoOnDark)}`}>
    {chain.logoUrl ? (
      // eslint-disable-next-line @next/next/no-img-element
      <img src={resolveThumbUrl(chain.logoUrl)} alt="" className="max-h-4 max-w-5 object-contain" />
    ) : null}
  </span>
);

// what a receipt (or all of them) would cost today: at the same chain, with
// the change from what was paid (amber up, green down), at the cheapest chain
// for each product, and (one receipt) the whole receipt at other chains.
// Products with no price today count at what was paid, so every total
// covers the whole receipt. Three sizes: a card's footer line, a receipt
// page's panel (isDetail) and the all-receipts summary (isSummary).
export const ReceiptWorthToday = ({ worth, chainName, isSummary, isDetail }: IReceiptWorthTodayProps) => {
  const t = useTranslations('Account');
  const locale = useLocale();
  const diff = round(worth.atChain - worth.paid);
  const share = worth.paid > 0 ? (diff / worth.paid) * 100 : 0;
  const saveCheapest = round(worth.atChain - worth.cheapest);
  const pct = `${share > 0 ? '+' : ''}${share.toLocaleString(locale, { maximumFractionDigits: 1 })}%`;
  const tone = diff > 0 ? 'bg-amber-soft text-foreground' : diff < 0 ? 'bg-teal-soft text-teal' : 'bg-background text-slate';
  const Icon = diff >= 0 ? ArrowTrendingUpIcon : ArrowTrendingDownIcon;
  const day = new Date(`${worth.day}T12:00:00`).toLocaleDateString(locale, { day: 'numeric', month: 'short' });
  const chains = worth.chains ?? [];
  const pill = (
    <span className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-xs font-medium tabular-nums ${tone}`}>
      <Icon aria-hidden className="size-3.5" />
      {diff === 0 ? t('worthSame') : `${diff > 0 ? '+' : '−'}${formatDenars(Math.abs(diff), locale)} · ${pct}`}
    </span>
  );
  const versus = (total: number) => {
    const d = round(total - worth.paid);
    return d === 0 ? t('worthSame') : `${d > 0 ? '+' : '−'}${formatDenars(Math.abs(d), locale)}`;
  };

  if (worth.atChainLines === 0 && worth.cheapestLines === 0) {
    return <p className="text-xs text-slate">{t('worthNoPrices')}</p>;
  }

  if (isSummary || isDetail) {
    return (
      <div className="flex flex-col gap-4">
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
          <div>
            <p className="text-xs text-slate">{t('worthPaid')}</p>
            <p className="text-xl font-semibold tabular-nums">{formatDenars(worth.paid, locale)}</p>
          </div>
          <div>
            <p className="text-xs text-slate">
              {chainName ? t('worthTodayAtDay', { store: chainName, day }) : t('worthTodaySame', { day })}
            </p>
            <p className="flex flex-wrap items-center gap-2 text-xl font-semibold tabular-nums">
              {formatDenars(worth.atChain, locale)}
              {pill}
            </p>
          </div>
          <div>
            <p className="text-xs text-slate">{t('worthCheapest')}</p>
            <p className="text-xl font-semibold text-teal tabular-nums">{formatDenars(worth.cheapest, locale)}</p>
            <p className="mt-1 text-xs leading-snug text-slate">{t('worthCheapestHint')}</p>
          </div>
        </div>
        {isDetail && chains.length > 0 ? (
          <div>
            <p className="text-xs font-medium text-slate">{t('worthOtherChains')}</p>
            <ul className="mt-1.5 flex flex-col divide-y divide-line rounded-card border border-line bg-surface">
              {chains.map((chain) => (
                <li key={chain.chainId} className="flex items-center gap-3 px-3 py-2 text-sm">
                  <ChainMark chain={chain} />
                  <span className="min-w-0 flex-1">
                    <span className="font-medium text-foreground">{chain.name}</span>
                    <span className="ml-2 text-xs text-slate">
                      {t('worthChainFound', { found: chain.found, total: worth.matchedLines ?? chain.found })}
                    </span>
                  </span>
                  <span className="font-semibold tabular-nums text-foreground">{formatDenars(chain.total, locale)}</span>
                  <span
                    className={`w-20 text-right text-xs tabular-nums ${chain.total < worth.paid ? 'text-teal' : 'text-slate'}`}
                  >
                    {versus(chain.total)}
                  </span>
                </li>
              ))}
            </ul>
          </div>
        ) : null}
        <p className="text-xs text-slate">
          {diff > 0
            ? t('worthSummaryUp', { amount: formatDenars(diff, locale), pct })
            : diff < 0
              ? t('worthSummaryDown', { amount: formatDenars(-diff, locale), pct })
              : t('worthSummarySame')}{' '}
          {saveCheapest > 0 ? t('worthSummaryCheapest', { amount: formatDenars(saveCheapest, locale) }) : null}{' '}
          {t('worthMissingNote')}
        </p>
      </div>
    );
  }

  // a card's footer: today at the chain, the change and the cheapest mix
  // (other chains are in the card's popup)
  return (
    <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5 text-xs">
      <span className="text-slate">
        {chainName ? t('worthTodayAt', { store: chainName }) : t('worthTodayLabel')}{' '}
        <span className="font-medium text-foreground tabular-nums">{formatDenars(worth.atChain, locale)}</span>
      </span>
      {pill}
      {saveCheapest > 0 ? (
        <span className="text-slate" title={t('worthCheapestHint')}>
          {t('worthCheapestShort')}{' '}
          <span className="font-medium text-teal tabular-nums">{formatDenars(worth.cheapest, locale)}</span>
        </span>
      ) : null}
    </div>
  );
};
