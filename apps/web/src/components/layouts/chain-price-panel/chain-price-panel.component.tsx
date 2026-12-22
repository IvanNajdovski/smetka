'use client';

import { useState } from 'react';
import { useLocale, useTranslations } from 'next-intl';
import { ArrowDownIcon, ArrowRightIcon, ArrowUpIcon, ChevronDownIcon, ChevronRightIcon, InformationCircleIcon, NewspaperIcon } from '@heroicons/react/20/solid';

import { Link } from '@/i18n/navigation';
import { useLocalName } from '@/hooks/use-local-name/use-local-name.hook';
import { formatLongDay } from '@/utils/helpers/date.helpers';
import { formatCount } from '@/utils/helpers/price.helpers';

import { PRICE_BAR_FULL_PCT, PRICE_LEVEL_EVEN_PCT, PRICE_LEVEL_VISIBLE_DEPARTMENTS } from './chain-price-panel.constants';
import type { IChainPricePanelProps } from './chain-price-panel.types';

// percent off the market: an index of 0.91 is -9
const pctOff = (index: number) => Math.round((index - 1) * 100);

// The hero slide's right-hand panel: how the chain's prices sit against the
// other chains' (the overall index, then its biggest departments as bars
// growing left for cheaper, right for dearer, each opening what the chain
// sells there), its shelf prices that moved
// this week, and a small link to its flyers. On phones each department's
// bar goes under its name and percentage, full width. Numbers only, so it doesn't
// repeat the product cards under the slide.
export const ChainPricePanel = ({ chainSlug, priceLevel, priceMoves, flyers }: IChainPricePanelProps) => {
  const t = useTranslations('ChainHero');
  const locale = useLocale();
  const [showInfo, setShowInfo] = useState(false);
  const [showAll, setShowAll] = useState(false);
  const localName = useLocalName();
  const overall = priceLevel ? pctOff(priceLevel.index) : 0;
  const even = Math.abs(overall) < PRICE_LEVEL_EVEN_PCT;
  const allDepartments = priceLevel?.departments ?? [];
  const hidden = allDepartments.length - PRICE_LEVEL_VISIBLE_DEPARTMENTS;
  const departments = showAll ? allDepartments : allDepartments.slice(0, PRICE_LEVEL_VISIBLE_DEPARTMENTS);

  return (
    <div className="relative flex h-full flex-col gap-5 p-5 sm:p-6">
      {priceLevel ? (
        <section aria-labelledby={`price-level-${chainSlug}`}>
          <p id={`price-level-${chainSlug}`} className="text-xs font-medium tracking-wide text-slate uppercase">
            {t('priceLevel')}
          </p>
          <p className="mt-1 text-3xl font-semibold tracking-tight text-foreground">
            {even ? t('priceEven') : overall < 0 ? t('priceBelow', { pct: -overall }) : t('priceAbove', { pct: overall })}
          </p>
          <p className="mt-0.5 text-sm text-ink-2">{t('priceCompared', { count: priceLevel.productsCompared, countText: formatCount(priceLevel.productsCompared, locale) })}</p>

          <ul id={`price-departments-${chainSlug}`} className="mt-4 flex flex-col gap-3 sm:gap-2">
            {departments.map((d) => {
              const pct = pctOff(d.index);
              const width = `${Math.min(Math.abs(pct) / PRICE_BAR_FULL_PCT, 1) * 50}%`;
              return (
                <li key={d.id}>
                  <Link
                    href={`/chains/${chainSlug}/${d.id}`}
                    className="group grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-3 gap-y-1 text-sm focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-teal sm:grid-cols-[minmax(0,12rem)_minmax(0,1fr)_3rem]"
                  >
                    <span className="flex min-w-0 items-center gap-0.5 text-ink-2 group-hover:text-foreground">
                      <span className="truncate group-hover:underline">{localName({ mk: d.name, en: d.nameEn, sq: d.nameSq })}</span>
                      <ChevronRightIcon aria-hidden className="size-4 shrink-0 text-slate" />
                    </span>
                    <span aria-hidden className="relative col-span-2 row-start-2 h-2 bg-line sm:col-span-1 sm:row-start-auto">
                      <span className="absolute inset-y-[-3px] left-1/2 w-px bg-ink-2/40" />
                      {pct !== 0 ? (
                        <span
                          className={`absolute inset-y-0 ${pct < 0 ? 'right-1/2 bg-teal' : 'left-1/2 bg-amber'}`}
                          style={{ width }}
                        />
                      ) : null}
                    </span>
                    <span className={`text-right font-medium tabular-nums ${pct < 0 ? 'text-teal' : pct > 0 ? 'text-amber' : 'text-slate'}`}>
                      {pct === 0 ? '0%' : `${pct > 0 ? '+' : '−'}${Math.abs(pct)}%`}
                    </span>
                  </Link>
                </li>
              );
            })}
          </ul>
          {hidden > 0 ? (
            <button
              type="button"
              onClick={() => setShowAll((v) => !v)}
              aria-expanded={showAll}
              aria-controls={`price-departments-${chainSlug}`}
              className="mt-2 inline-flex items-center gap-1 text-sm font-medium text-ink-2 hover:text-foreground focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-teal"
            >
              {showAll ? t('priceFewer') : t('priceAll', { count: hidden })}
              <ChevronDownIcon aria-hidden className={`size-4 transition-transform ${showAll ? 'rotate-180' : ''}`} />
            </button>
          ) : null}
        </section>
      ) : null}

      {priceMoves ? (
        <section aria-labelledby={`price-moves-${chainSlug}`} className={priceLevel ? 'border-t border-line pt-4' : ''}>
          <div className="flex items-center gap-1">
            <h3 id={`price-moves-${chainSlug}`} className="text-base font-semibold text-foreground">
              {t('priceMoves')}
            </h3>
            <button
              type="button"
              aria-label={t('priceMovesInfo')}
              aria-expanded={showInfo}
              aria-controls={`price-info-${chainSlug}`}
              onClick={() => setShowInfo((open) => !open)}
              className="flex size-8 shrink-0 items-center justify-center rounded-full text-ink-2 hover:text-teal focus-visible:outline-2 focus-visible:outline-teal"
            >
              <InformationCircleIcon aria-hidden className="size-5" />
            </button>
          </div>
          <p className="text-sm text-ink-2">
            {t('priceMovesSince', {
              // by hand: Intl prints mk/sq differently in Node and Chrome,
              // and the hero is server-rendered (React error #418)
              since: formatLongDay(priceMoves.since, locale),
            })}
          </p>
          <p id={`price-info-${chainSlug}`} hidden={!showInfo} className="mt-2 text-sm text-ink-2">
            {t('priceMovesExplanation')}
          </p>
          {priceMoves.down + priceMoves.up > 0 ? (
            <>
              <p className="mt-1.5 flex flex-col gap-1 text-base font-medium text-foreground">
                <span className="inline-flex items-center gap-1">
                  <ArrowDownIcon aria-hidden className="size-4 text-teal" />
                  {t('pricesDown', { count: priceMoves.down, countText: formatCount(priceMoves.down, locale) })}
                </span>
                <span className="inline-flex items-center gap-1">
                  <ArrowUpIcon aria-hidden className="size-4 text-amber" />
                  {t('pricesUp', { count: priceMoves.up, countText: formatCount(priceMoves.up, locale) })}
                </span>
              </p>
              {priceMoves.topDepartment ? (
                <p className="mt-0.5 text-sm text-ink-2">
                  {t('pricesMostIn', {
                    department: localName({
                      mk: priceMoves.topDepartment.name,
                      en: priceMoves.topDepartment.nameEn,
                      sq: priceMoves.topDepartment.nameSq,
                    }),
                  })}
                </p>
              ) : null}
            </>
          ) : (
            <p className="mt-1.5 text-base text-ink-2">{t('pricesSteady', { count: priceMoves.compared, countText: formatCount(priceMoves.compared, locale) })}</p>
          )}
        </section>
      ) : null}

      {flyers?.length ? (
        <Link
          href={`/chains/${chainSlug}#flyers`}
          className="mt-auto inline-flex items-center gap-1.5 self-start text-sm font-medium text-foreground hover:text-teal focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-teal"
        >
          <NewspaperIcon aria-hidden className="size-4 text-ink-2" />
          {t('flyersLink', { count: flyers.length })}
          <ArrowRightIcon aria-hidden className="size-3.5" />
        </Link>
      ) : null}
    </div>
  );
};
