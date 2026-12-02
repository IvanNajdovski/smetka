'use client';

import { useEffect, useId, useRef, useState } from 'react';
import { useLocale, useTranslations } from 'next-intl';

import { formatDenars } from '@/utils/helpers/price.helpers';

import { CHART_HEIGHT, CHART_PAD, CHART_Y_TICKS } from './cost-over-time-chart.constants';
import { nearestIndex, niceTicks } from './cost-over-time-chart.helpers';
import type { ICostOverTimeChartProps } from './cost-over-time-chart.types';

// the same products, same quantities, same chains, week by week: one teal
// line, a dashed line at what was paid, a mark on the purchase week (one
// receipt), and a crosshair with the week's cost on hover or tap; a table
// for screen readers
export const CostOverTimeChart = ({ data, title }: ICostOverTimeChartProps) => {
  const t = useTranslations('Account');
  const locale = useLocale();
  const titleId = useId();
  const boxRef = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(640);
  const [hover, setHover] = useState<number | null>(null);

  useEffect(() => {
    const box = boxRef.current;
    if (!box) return;
    const observer = new ResizeObserver(([entry]) => setWidth(Math.max(280, Math.round(entry.contentRect.width))));
    observer.observe(box);
    return () => observer.disconnect();
  }, []);

  const weeks = data.weeks;
  if (weeks.length < 2) {
    return <p className="text-sm text-slate">{t('costNotEnough')}</p>;
  }

  const plotW = width - CHART_PAD.left - CHART_PAD.right;
  const plotH = CHART_HEIGHT - CHART_PAD.top - CHART_PAD.bottom;
  const values = weeks.map((w) => w.total);
  const ticks = niceTicks(Math.min(...values, data.paid), Math.max(...values, data.paid), CHART_Y_TICKS);
  const yMin = ticks[0];
  const yMax = ticks[ticks.length - 1];
  const x = (i: number) => CHART_PAD.left + (i / (weeks.length - 1)) * plotW;
  const y = (v: number) => CHART_PAD.top + (1 - (v - yMin) / (yMax - yMin || 1)) * plotH;
  const path = weeks.map((w, i) => `${i === 0 ? 'M' : 'L'}${x(i).toFixed(1)},${y(w.total).toFixed(1)}`).join(' ');
  const day = (iso: string, withYear = false) =>
    new Date(`${iso}T12:00:00`).toLocaleDateString(locale, { day: 'numeric', month: 'short', ...(withYear ? { year: 'numeric' } : {}) });
  // month labels: the first week of each month, thinned to fit
  const monthStarts = weeks
    .map((w, i) => ({ i, w }))
    .filter(({ w, i }) => i === 0 || w.week.slice(0, 7) !== weeks[i - 1].week.slice(0, 7));
  const every = Math.max(1, Math.ceil(monthStarts.length / Math.max(2, Math.floor(plotW / 70))));
  const purchaseIndex = data.purchasedOn
    ? weeks.findIndex((w, i) => w.week <= data.purchasedOn! && (weeks[i + 1]?.week ?? '9999') > data.purchasedOn!)
    : -1;

  const first = weeks[0].total;
  const last = weeks[weeks.length - 1].total;
  const change = first > 0 ? ((last - first) / first) * 100 : 0;
  const changeText = `${change > 0 ? '+' : ''}${change.toLocaleString(locale, { maximumFractionDigits: 1 })}%`;
  const shown = hover !== null ? weeks[hover] : undefined;

  return (
    <figure aria-labelledby={titleId} className="flex flex-col gap-2">
      <figcaption id={titleId} className="flex flex-wrap items-baseline justify-between gap-2">
        <span className="text-sm font-semibold text-foreground">{title}</span>
        <span className="text-xs text-slate">
          {t('costChange', { from: day(weeks[0].week), change: changeText })}
        </span>
      </figcaption>
      <div ref={boxRef} className="relative w-full">
        <svg
          viewBox={`0 0 ${width} ${CHART_HEIGHT}`}
          width="100%"
          height={CHART_HEIGHT}
          role="img"
          aria-label={t('costChartLabel', {
            from: day(weeks[0].week),
            first: formatDenars(first, locale),
            last: formatDenars(last, locale),
          })}
          className="touch-none overflow-visible select-none"
          onPointerMove={(e) => {
            const rect = e.currentTarget.getBoundingClientRect();
            setHover(nearestIndex(((e.clientX - rect.left) / rect.width) * width, CHART_PAD.left, plotW, weeks.length));
          }}
          onPointerLeave={() => setHover(null)}
        >
          {/* recessive grid and y labels */}
          {ticks.map((v) => (
            <g key={v}>
              <line x1={CHART_PAD.left} x2={width - CHART_PAD.right} y1={y(v)} y2={y(v)} className="stroke-line" strokeWidth={1} />
              <text x={CHART_PAD.left - 8} y={y(v)} dy="0.32em" textAnchor="end" className="fill-slate text-[11px] tabular-nums">
                {formatDenars(v, locale)}
              </text>
            </g>
          ))}
          {monthStarts
            .filter((_, k) => k % every === 0)
            .map(({ i, w }) => (
              <text key={w.week} x={x(i)} y={CHART_HEIGHT - 8} textAnchor="middle" className="fill-slate text-[11px]">
                {new Date(`${w.week}T12:00:00`).toLocaleDateString(locale, { month: 'short' })}
              </text>
            ))}
          {/* what was paid */}
          <line
            x1={CHART_PAD.left}
            x2={width - CHART_PAD.right}
            y1={y(data.paid)}
            y2={y(data.paid)}
            className="stroke-slate"
            strokeWidth={1.5}
            strokeDasharray="4 4"
          />
          <text x={width - CHART_PAD.right} y={y(data.paid) - 6} textAnchor="end" className="fill-slate text-[11px]">
            {t('costPaidLine', { amount: formatDenars(data.paid, locale) })}
          </text>
          {purchaseIndex >= 0 ? (
            <g>
              <line x1={x(purchaseIndex)} x2={x(purchaseIndex)} y1={CHART_PAD.top} y2={CHART_PAD.top + plotH} className="stroke-amber" strokeWidth={1.5} />
              <text x={x(purchaseIndex) + 4} y={CHART_PAD.top + 10} className="fill-foreground text-[11px]">
                {t('costBought')}
              </text>
            </g>
          ) : null}
          <path d={path} fill="none" className="stroke-teal" strokeWidth={2} strokeLinejoin="round" strokeLinecap="round" />
          {/* the latest week, labelled */}
          <circle cx={x(weeks.length - 1)} cy={y(last)} r={4} className="fill-teal stroke-surface" strokeWidth={2} />
          {shown && hover !== null ? (
            <g pointerEvents="none">
              <line x1={x(hover)} x2={x(hover)} y1={CHART_PAD.top} y2={CHART_PAD.top + plotH} className="stroke-slate/60" strokeWidth={1} />
              <circle cx={x(hover)} cy={y(shown.total)} r={5} className="fill-teal stroke-surface" strokeWidth={2} />
            </g>
          ) : null}
        </svg>
        {shown && hover !== null ? (
          <div
            className="pointer-events-none absolute top-0 z-10 rounded-control border border-line bg-surface px-2.5 py-1.5 text-xs shadow-md"
            style={{
              left: `${(x(hover) / width) * 100}%`,
              transform: `translateX(${hover > weeks.length / 2 ? 'calc(-100% - 8px)' : '8px'})`,
            }}
          >
            <p className="text-slate">{t('costWeekOf', { day: day(shown.week, true) })}</p>
            <p className="font-semibold text-foreground tabular-nums">{formatDenars(shown.total, locale)}</p>
            <p className="text-slate tabular-nums">
              {shown.total === data.paid
                ? t('costSameAsPaid')
                : shown.total > data.paid
                  ? t('costMoreThanPaid', { amount: formatDenars(shown.total - data.paid, locale) })
                  : t('costLessThanPaid', { amount: formatDenars(data.paid - shown.total, locale) })}
            </p>
          </div>
        ) : null}
      </div>
      <p className="text-xs text-slate">{t('costNote', { lines: data.lines })}</p>
      <table className="sr-only">
        <caption>{title}</caption>
        <thead>
          <tr>
            <th scope="col">{t('costWeek')}</th>
            <th scope="col">{t('costTotal')}</th>
          </tr>
        </thead>
        <tbody>
          {weeks.map((w) => (
            <tr key={w.week}>
              <td>{day(w.week, true)}</td>
              <td>{formatDenars(w.total, locale)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </figure>
  );
};
