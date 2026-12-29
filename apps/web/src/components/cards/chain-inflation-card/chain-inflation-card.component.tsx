'use client';

import { useState } from 'react';
import { useLocale, useTranslations } from 'next-intl';
import { chainInflationRows, inflationMonths, personalInflation, signedPct } from '@smetka/api-client';

import { formatDenars } from '@/utils/helpers/price.helpers';

import { ChainMark } from '@/components/indicators/chain-mark/chain-mark.component';
import { SegmentedControl } from '@/components/inputs/segmented-control/segmented-control.component';

import type { IChainInflationCardProps } from './chain-inflation-card.types';

const toneOf = (changePct: number) => (changePct > 0 ? 'text-danger' : changePct < 0 ? 'text-teal' : 'text-foreground');

// My inflation on Receipts (apps/mobile's Home card and /inflation): the
// user's own figure, then the same products at every chain with enough of
// them, with what they cost there, since the chain that rose least isn't
// always the cheapest. Nothing until some chain has a figure.
export const ChainInflationCard = ({ data, cost }: IChainInflationCardProps) => {
  const locale = useLocale();
  const t = useTranslations('Inflation');
  const [picked, setPicked] = useState<string>();
  const periods = inflationMonths(data);
  const months = periods.find((m) => String(m) === picked) ?? periods[0];
  if (months === undefined) return null;
  const own = personalInflation(cost?.weeks ?? []).find((p) => p.months === months);

  return (
    <section aria-labelledby="my-inflation" className="rounded-card border border-line bg-background p-4">
      <h2 id="my-inflation" className="mb-3 text-sm font-semibold text-foreground">
        {t('title')}
      </h2>
      {periods.length > 1 ? (
        <SegmentedControl
          label={t('period')}
          options={periods.map((m) => ({ value: String(m), label: t('months', { months: m }) }))}
          value={String(months)}
          onChange={setPicked}
        />
      ) : (
        <p className="text-xs text-slate">{t('periodAgo', { months })}</p>
      )}
      {own ? (
        <p className="mt-3 flex items-baseline justify-between gap-3 text-sm text-foreground">
          {t('ownBasket')}
          <span className={`text-2xl font-semibold tabular-nums ${toneOf(own.changePct)}`}>{signedPct(own.changePct, locale)}</span>
        </p>
      ) : null}
      <h3 className="mt-4 border-t border-line pt-3 text-sm font-semibold text-foreground">{t('onlyAt')}</h3>
      <ul className="mt-3 flex flex-col gap-3">
        {chainInflationRows(data, months).map(({ chain, period }) => (
          <li key={chain.chainId} className="flex items-start gap-3">
            <ChainMark logoUrl={chain.logoUrl} logoOnDark={chain.logoOnDark} name={chain.name} size="sm" />
            <div className="min-w-0 flex-1 text-sm">
              <p className="font-medium text-foreground">
                {chain.name}
                {chain.isUsual ? <span className="ml-2 text-xs font-normal text-slate">{t('usual')}</span> : null}
              </p>
              {period ? (
                <p className="text-xs leading-relaxed text-slate">
                  {t('found', { found: period.products, total: data.products })}
                  {period.totalUsual > 0
                    ? `. ${t('cost', { here: formatDenars(period.totalHere, locale), usual: formatDenars(period.totalUsual, locale) })}`
                    : null}
                </p>
              ) : null}
            </div>
            {period ? (
              <span className={`shrink-0 font-semibold tabular-nums ${toneOf(period.changePct)}`}>
                {signedPct(period.changePct, locale)}
              </span>
            ) : (
              <span className="shrink-0 text-xs text-slate">{t('noHistory')}</span>
            )}
          </li>
        ))}
      </ul>
      <p className="mt-4 text-xs leading-relaxed text-slate">{t('note')}</p>
    </section>
  );
};
