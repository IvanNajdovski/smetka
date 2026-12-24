'use client';

import type { KeyboardEvent, PointerEvent } from 'react';
import { useEffect, useId, useRef, useState } from 'react';
import { useLocale, useTranslations } from 'next-intl';
import { buildCostChart, costRanges, costWeeksIn, nearestPoint } from '@smetka/api-client';
import { FilterChip } from '@smetka/ui';

import { formatDay, formatShortDay, formatShortMonth } from '@/utils/helpers/date.helpers';
import { formatDenars } from '@/utils/helpers/price.helpers';

import { InfoNote } from '@/components/indicators/info-note/info-note.component';

import { CHART_HEIGHT, CHART_MIN_WIDTH, CHART_PAD } from './cost-over-time-chart.constants';
import type { ICostOverTimeChartProps } from './cost-over-time-chart.types';

// the same products, same quantities, same chains, week by week: the cost as
// one line, tinted against the dashed "paid" line (red while it costs more
// than was paid, teal while less), a dot on the purchase week (one receipt),
// and the picked period's change on top. Pointer, tap or arrow keys show a
// week; a table for screen readers. The geometry is @smetka/api-client's
// buildCostChart, shared with the mobile app.
export const CostOverTimeChart = ({ data, title }: ICostOverTimeChartProps) => {
  const t = useTranslations('Account');
  const locale = useLocale();
  const id = useId();
  const boxRef = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(640);
  const [active, setActive] = useState<number | null>(null);
  const [months, setMonths] = useState<number>();

  useEffect(() => {
    const box = boxRef.current;
    if (!box) return;
    const observer = new ResizeObserver(([entry]) =>
      setWidth(Math.max(CHART_MIN_WIDTH, Math.round(entry.contentRect.width))),
    );
    observer.observe(box);
    return () => observer.disconnect();
  }, []);

  const weeks = costWeeksIn(data.weeks, months);
  const chart = buildCostChart(weeks, data, { width, height: CHART_HEIGHT, pad: CHART_PAD });
  if (!chart) {
    return <p className="text-sm text-slate">{t('costNotEnough')}</p>;
  }

  const { points, paidY, boughtIndex, changePct } = chart;
  const lastIndex = points.length - 1;
  const right = width - CHART_PAD.right;
  const bottom = CHART_HEIGHT - CHART_PAD.bottom;
  const ranges = costRanges(data.weeks.length);
  const shown = active !== null ? points[active] : undefined;
  const bought = boughtIndex !== undefined ? points[boughtIndex] : undefined;
  const changeText = `${changePct > 0 ? '+' : ''}${changePct.toLocaleString(locale, { maximumFractionDigits: 1 })}%`;

  const versusPaid = (total: number) => {
    const diff = Math.round((total - data.paid) * 100) / 100;
    if (diff === 0) return t('costSameAsPaid');
    return diff > 0
      ? t('costMoreThanPaid', { amount: formatDenars(diff, locale) })
      : t('costLessThanPaid', { amount: formatDenars(-diff, locale) });
  };

  const pickRange = (next?: number) => {
    setMonths(next);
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
  const current = shown ?? points[lastIndex];

  return (
    <figure aria-labelledby={`${id}-title`} className="flex flex-col gap-3">
      <div className="flex flex-wrap items-end justify-between gap-x-4 gap-y-2">
        <figcaption>
          <span id={`${id}-title`} className="block text-sm font-semibold text-foreground">
            {title}
          </span>
          <span className="mt-1 flex items-baseline gap-1.5">
            <span
              className={`text-2xl font-semibold ${changePct > 0 ? 'text-danger' : changePct < 0 ? 'text-teal' : 'text-foreground'}`}
            >
              {changeText}
            </span>
            <span className="text-xs text-slate">{t('costSince', { from: formatShortDay(points[0].week, locale) })}</span>
          </span>
        </figcaption>
        {ranges.length > 0 ? (
          <div role="group" aria-label={t('costPeriod')} className="flex flex-wrap gap-1.5">
            {ranges.map((m) => (
              <FilterChip key={m} label={t('costMonths', { months: m })} checked={months === m} onChange={() => pickRange(m)} />
            ))}
            <FilterChip label={t('costAll')} checked={months === undefined} onChange={() => pickRange()} />
          </div>
        ) : null}
      </div>
      <div ref={boxRef} className="relative w-full">
        <svg
          viewBox={`0 0 ${width} ${CHART_HEIGHT}`}
          width="100%"
          height={CHART_HEIGHT}
          role="slider"
          tabIndex={0}
          aria-labelledby={`${id}-title`}
          aria-valuemin={0}
          aria-valuemax={lastIndex}
          aria-valuenow={active ?? lastIndex}
          aria-valuetext={`${t('costWeekOf', { day: formatDay(current.week, locale) })}: ${formatDenars(current.total, locale)}, ${versusPaid(current.total)}`}
          // pan-y: a finger on the chart still scrolls the page
          className="touch-pan-y rounded-control select-none not-focus-visible:outline-none focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-teal"
          onPointerDown={onPoint}
          onPointerMove={onPoint}
          onPointerLeave={(e) => {
            // a tapped week stays until the next tap or until focus leaves
            if (e.pointerType === 'mouse') setActive(null);
          }}
          onPointerCancel={() => setActive(null)}
          onBlur={() => setActive(null)}
          onKeyDown={onKeyDown}
        >
          <defs>
            <clipPath id={`${id}-dearer`}>
              <rect x={0} y={0} width={width} height={paidY} />
            </clipPath>
            <clipPath id={`${id}-cheaper`}>
              <rect x={0} y={paidY} width={width} height={CHART_HEIGHT - paidY} />
            </clipPath>
          </defs>
          {chart.yTicks.map(({ value, y }) => (
            <g key={value}>
              <line x1={CHART_PAD.left} x2={right} y1={y} y2={y} className="stroke-line" strokeWidth={1} />
              <text x={CHART_PAD.left - 8} y={y} dy="0.32em" textAnchor="end" className="fill-slate text-[11px] tabular-nums">
                {formatDenars(value, locale)}
              </text>
            </g>
          ))}
          {chart.xTicks.map(({ week, x, anchor }) => (
            <text key={week} x={x} y={CHART_HEIGHT - 8} textAnchor={anchor} className="fill-slate text-[11px]">
              {formatShortMonth(week, locale)}
            </text>
          ))}
          <path d={chart.area} clipPath={`url(#${id}-dearer)`} className="fill-danger/15" />
          <path d={chart.area} clipPath={`url(#${id}-cheaper)`} className="fill-teal/15" />
          <line x1={CHART_PAD.left} x2={right} y1={paidY} y2={paidY} className="stroke-slate" strokeWidth={1.5} strokeDasharray="6 4" />
          <path d={chart.line} fill="none" className="stroke-foreground" strokeWidth={2} strokeLinejoin="round" strokeLinecap="round" />
          {/* labels keep a ring of the card's color, so a line behind them stays readable */}
          <text
            x={right}
            y={chart.isPaidLabelAbove ? paidY - 7 : paidY + 15}
            textAnchor="end"
            className="fill-ink-2 stroke-background text-[11px]"
            strokeWidth={3}
            paintOrder="stroke"
          >
            {t('costPaidLine', { amount: formatDenars(data.paid, locale) })}
          </text>
          {bought ? (
            <g>
              <circle cx={bought.x} cy={bought.y} r={4.5} className="fill-background stroke-foreground" strokeWidth={2} />
              <text
                x={bought.x}
                y={bought.y - 11}
                textAnchor={bought.x - CHART_PAD.left < 24 ? 'start' : right - bought.x < 24 ? 'end' : 'middle'}
                className="fill-foreground stroke-background text-[11px]"
                strokeWidth={3}
                paintOrder="stroke"
              >
                {t('costBought')}
              </text>
            </g>
          ) : null}
          {boughtIndex !== lastIndex ? (
            <circle cx={points[lastIndex].x} cy={points[lastIndex].y} r={4} className="fill-foreground stroke-background" strokeWidth={2} />
          ) : null}
          {shown ? (
            <g pointerEvents="none">
              <line x1={shown.x} x2={shown.x} y1={CHART_PAD.top} y2={bottom} className="stroke-slate/60" strokeWidth={1} />
              <circle cx={shown.x} cy={shown.y} r={5} className="fill-foreground stroke-background" strokeWidth={2} />
            </g>
          ) : null}
        </svg>
        {shown ? (
          <div
            aria-hidden
            className="pointer-events-none absolute top-0 z-10 w-max max-w-44 rounded-control border border-line bg-surface px-2.5 py-1.5 text-xs shadow-md"
            style={{
              left: `${(shown.x / width) * 100}%`,
              transform: `translateX(${shown.x > width / 2 ? 'calc(-100% - 10px)' : '10px'})`,
            }}
          >
            <p className="text-sm font-semibold text-foreground">{formatDenars(shown.total, locale)}</p>
            <p className="text-ink-2">{versusPaid(shown.total)}</p>
            <p className="text-slate">{t('costWeekOf', { day: formatDay(shown.week, locale) })}</p>
            <p className="text-slate">{t('costPriced', { priced: shown.priced, lines: data.lines })}</p>
          </div>
        ) : null}
      </div>
      {chart.hasDearer || chart.hasCheaper ? (
        <ul className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-ink-2">
          {chart.hasDearer ? (
            <li className="flex items-center gap-1.5">
              <span aria-hidden className="size-3 rounded-chip border border-danger/40 bg-danger/15" />
              {t('costDearer')}
            </li>
          ) : null}
          {chart.hasCheaper ? (
            <li className="flex items-center gap-1.5">
              <span aria-hidden className="size-3 rounded-chip border border-teal/40 bg-teal/15" />
              {t('costCheaper')}
            </li>
          ) : null}
        </ul>
      ) : null}
      <InfoNote label={t('costHow')} text={t('costNote', { lines: data.lines })} />
      <table className="sr-only">
        <caption>{title}</caption>
        <thead>
          <tr>
            <th scope="col">{t('costWeek')}</th>
            <th scope="col">{t('costTotal')}</th>
            <th scope="col">{t('costPricedColumn')}</th>
          </tr>
        </thead>
        <tbody>
          {points.map((p) => (
            <tr key={p.week}>
              <td>{formatDay(p.week, locale)}</td>
              <td>{formatDenars(p.total, locale)}</td>
              <td>{t('costPriced', { priced: p.priced, lines: data.lines })}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </figure>
  );
};
