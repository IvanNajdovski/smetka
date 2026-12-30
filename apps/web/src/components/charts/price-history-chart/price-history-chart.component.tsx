'use client';

import type { KeyboardEvent, PointerEvent } from 'react';
import { useEffect, useId, useRef, useState } from 'react';
import { useLocale, useTranslations } from 'next-intl';
import { buildPriceHistoryChart, nearestPoint } from '@smetka/api-client';
import { FilterChip } from '@smetka/ui';

import { useProductPriceHistoryQuery } from '@/api/queries/landing/landing.queries';
import { formatDay, formatShortDay, formatShortMonth } from '@/utils/helpers/date.helpers';
import { formatDenars } from '@/utils/helpers/price.helpers';

import { InfoNote } from '@/components/indicators/info-note/info-note.component';

import { HISTORY_HEIGHT, HISTORY_MIN_WIDTH, HISTORY_PAD } from './price-history-chart.constants';
import type { IPriceHistoryChartProps } from './price-history-chart.types';

// "Price history" on the product page: the lowest price at any chain day by
// day, in steps; a chain's chip draws that chain's own line, with the lowest
// dashed behind it. Pointer, tap or arrow keys show a day; a table of each
// change for screen readers. It arrives after the page, and is left out
// with under two weeks of prices. The geometry is @smetka/api-client's
// buildPriceHistoryChart.
export const PriceHistoryChart = ({ goldProductId, sectionClassName }: IPriceHistoryChartProps) => {
  const t = useTranslations('PriceHistory');
  const locale = useLocale();
  const id = useId();
  const { data } = useProductPriceHistoryQuery(goldProductId);
  const boxRef = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(480);
  const [active, setActive] = useState<number | null>(null);
  const [chainId, setChainId] = useState<string>();

  const chart = data ? buildPriceHistoryChart(data, chainId, { width, height: HISTORY_HEIGHT, pad: HISTORY_PAD }) : undefined;
  const hasChart = Boolean(chart);

  useEffect(() => {
    const box = boxRef.current;
    if (!box) return;
    const observer = new ResizeObserver(([entry]) =>
      setWidth(Math.max(HISTORY_MIN_WIDTH, Math.round(entry.contentRect.width))),
    );
    observer.observe(box);
    return () => observer.disconnect();
  }, [hasChart]);

  if (!data || !chart) return null;

  const { points, low, high } = chart;
  const lastIndex = points.length - 1;
  const right = width - HISTORY_PAD.right;
  const bottom = HISTORY_HEIGHT - HISTORY_PAD.bottom;
  const picked = data.chains.find((c) => c.chain.id === chainId)?.chain;
  const shown = active !== null ? points[active] : undefined;
  const current = shown ?? points[lastIndex];
  const last = points[lastIndex];
  // a row for each day the price changed
  const changes = points.filter((p, i) => i === 0 || p.price !== points[i - 1].price);

  const priceText = (price?: number) => (price === undefined ? t('noPrice') : formatDenars(price, locale));
  const chainsText = (p: typeof current) => p.chains.map((c) => c.name).join(', ');

  const pick = (next?: string) => {
    setChainId(next);
    setActive(null);
  };
  const onPoint = (e: PointerEvent<SVGSVGElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    setActive(nearestPoint(points, ((e.clientX - rect.left) / rect.width) * width));
  };
  const onKeyDown = (e: KeyboardEvent<SVGSVGElement>) => {
    const from = active ?? lastIndex;
    const to = { ArrowLeft: from - 1, ArrowRight: from + 1, Home: 0, End: lastIndex }[e.key];
    if (e.key === 'Escape') setActive(null);
    if (to === undefined) return;
    e.preventDefault();
    setActive(Math.max(0, Math.min(lastIndex, to)));
  };

  return (
    <section className={sectionClassName} aria-labelledby={`${id}-title`}>
      <h2 id={`${id}-title`} className="text-lg font-semibold tracking-tight">
        {t('title')}
      </h2>
      <p className="mt-1 text-sm text-slate">
        {low.price === high.price
          ? t('unchanged', { price: formatDenars(low.price, locale), from: formatDay(points[0].day, locale) })
          : t('range', {
              low: formatDenars(low.price, locale),
              lowDay: formatShortDay(low.day, locale),
              high: formatDenars(high.price, locale),
              highDay: formatShortDay(high.day, locale),
            })}
      </p>
      <div ref={boxRef} className="relative mt-4 w-full">
        <svg
          viewBox={`0 0 ${width} ${HISTORY_HEIGHT}`}
          width="100%"
          height={HISTORY_HEIGHT}
          role="slider"
          tabIndex={0}
          aria-labelledby={`${id}-title`}
          aria-valuemin={0}
          aria-valuemax={lastIndex}
          aria-valuenow={active ?? lastIndex}
          aria-valuetext={[formatDay(current.day, locale), priceText(current.price), chainsText(current)].filter(Boolean).join(', ')}
          // pan-y: a finger on the graph still scrolls the page
          className="touch-pan-y rounded-control select-none not-focus-visible:outline-none focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-teal"
          onPointerDown={onPoint}
          onPointerMove={onPoint}
          onPointerLeave={(e) => {
            // a tapped day stays until the next tap or until focus leaves
            if (e.pointerType === 'mouse') setActive(null);
          }}
          onPointerCancel={() => setActive(null)}
          onBlur={() => setActive(null)}
          onKeyDown={onKeyDown}
        >
          {chart.yTicks.map(({ value, y }) => (
            <g key={value}>
              <line x1={HISTORY_PAD.left} x2={right} y1={y} y2={y} className="stroke-line" strokeWidth={1} />
              <text x={HISTORY_PAD.left - 8} y={y} dy="0.32em" textAnchor="end" className="fill-slate text-[11px] tabular-nums">
                {formatDenars(value, locale)}
              </text>
            </g>
          ))}
          {chart.xTicks.map(({ day, x, anchor }) => (
            <text key={day} x={x} y={HISTORY_HEIGHT - 8} textAnchor={anchor} className="fill-slate text-[11px]">
              {formatShortMonth(day, locale)}
            </text>
          ))}
          {chart.lowestLine ? (
            <path d={chart.lowestLine} fill="none" className="stroke-slate" strokeWidth={1.5} strokeDasharray="4 4" />
          ) : null}
          <path d={chart.line} fill="none" className="stroke-teal" strokeWidth={2} strokeLinejoin="round" strokeLinecap="round" />
          {last.y !== undefined ? (
            <circle cx={last.x} cy={last.y} r={4} className="fill-teal stroke-surface" strokeWidth={2} />
          ) : null}
          {shown ? (
            <g pointerEvents="none">
              <line x1={shown.x} x2={shown.x} y1={HISTORY_PAD.top} y2={bottom} className="stroke-slate/60" strokeWidth={1} />
              {shown.y !== undefined ? (
                <circle cx={shown.x} cy={shown.y} r={5} className="fill-teal stroke-surface" strokeWidth={2} />
              ) : null}
            </g>
          ) : null}
        </svg>
        {shown ? (
          <div
            aria-hidden
            className="pointer-events-none absolute top-0 z-10 w-max max-w-48 rounded-control border border-line bg-surface px-2.5 py-1.5 text-xs shadow-md"
            style={{
              left: `${(shown.x / width) * 100}%`,
              transform: `translateX(${shown.x > width / 2 ? 'calc(-100% - 10px)' : '10px'})`,
            }}
          >
            <p className="text-sm font-semibold text-foreground">{priceText(shown.price)}</p>
            {shown.chains.length ? <p className="text-ink-2">{chainsText(shown)}</p> : null}
            {picked && shown.lowest !== undefined && shown.lowest !== shown.price ? (
              <p className="text-ink-2">{t('lowestThen', { price: formatDenars(shown.lowest, locale) })}</p>
            ) : null}
            <p className="text-slate">{formatDay(shown.day, locale)}</p>
          </div>
        ) : null}
      </div>
      {picked ? (
        <ul className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-xs text-ink-2">
          <li className="flex items-center gap-1.5">
            <span aria-hidden className="w-4 border-t-2 border-teal" />
            {picked.name}
          </li>
          <li className="flex items-center gap-1.5">
            <span aria-hidden className="w-4 border-t-2 border-dashed border-slate" />
            {t('lowest')}
          </li>
        </ul>
      ) : null}
      {data.chains.length > 1 ? (
        <div role="group" aria-label={t('choose')} className="mt-3 flex flex-wrap gap-1.5">
          <FilterChip label={t('lowest')} checked={!picked} onChange={() => pick()} />
          {data.chains.map(({ chain }) => (
            <FilterChip
              key={chain.id}
              label={chain.name}
              checked={chain.id === chainId}
              onChange={() => pick(chain.id === chainId ? undefined : chain.id)}
            />
          ))}
        </div>
      ) : null}
      <div className="mt-3">
        <InfoNote label={t('how')} text={t('note')} />
      </div>
      <table className="sr-only">
        <caption>{picked ? `${t('title')}: ${picked.name}` : t('title')}</caption>
        <thead>
          <tr>
            <th scope="col">{t('day')}</th>
            <th scope="col">{t('price')}</th>
            <th scope="col">{t('chain')}</th>
          </tr>
        </thead>
        <tbody>
          {changes.map((p) => (
            <tr key={p.day}>
              <td>{formatDay(p.day, locale)}</td>
              <td>{priceText(p.price)}</td>
              <td>{chainsText(p)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </section>
  );
};
