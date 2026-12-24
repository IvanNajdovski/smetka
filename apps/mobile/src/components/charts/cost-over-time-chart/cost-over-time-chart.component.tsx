import { buildCostChart, costRanges, costWeeksIn, nearestPoint } from '@smetka/api-client';
import { useUnstableNativeVariable } from 'nativewind';
import { useId, useState } from 'react';
import type { AccessibilityActionEvent, GestureResponderEvent } from 'react-native';
import { Pressable, Text, View } from 'react-native';
import Svg, { Circle, ClipPath, Defs, G, Line, Path, Rect, Text as SvgText } from 'react-native-svg';
import { useTranslations } from 'use-intl';

import { InfoNote } from '@/components/indicators/info-note/info-note.component';
import { useLocale } from '@/context/locale/useLocale.hook';
import { formatDenars, formatLongDay, formatPercent, formatShortMonth } from '@/utils/helpers/format.helpers';

import { CHART_HEIGHT, CHART_PAD, LABEL_SIZE, TINT_OPACITY } from './cost-over-time-chart.constants';
import type { ICostOverTimeChartProps, TChartToken } from './cost-over-time-chart.types';

// SVG shapes take colors as props, so read the theme tokens
const useToken = (name: TChartToken): string => String(useUnstableNativeVariable(`--${name}`) ?? '');

// apps/web's cost-over-time chart: the same products in the same quantities
// at the same chains, week by week, tinted against the dashed "paid" line
// (red while dearer than what was paid, teal while cheaper). Touch or drag
// sideways to read a week above the plot; a vertical drag still scrolls.
export const CostOverTimeChart = ({ data, title }: ICostOverTimeChartProps) => {
  const { locale } = useLocale();
  const t = useTranslations('CostChart');
  const id = useId().replace(/\W/g, '');
  const [width, setWidth] = useState(0);
  const [active, setActive] = useState<number | null>(null);
  const [months, setMonths] = useState<number>();
  const foreground = useToken('foreground');
  const slate = useToken('slate');
  const line = useToken('line');
  const background = useToken('background');
  const danger = useToken('danger');
  const teal = useToken('teal');

  const weeks = costWeeksIn(data.weeks, months);
  if (weeks.length < 2) return null;
  // laid out once the width is known; the change on top doesn't need it
  const chart = buildCostChart(weeks, data, { width: width || 320, height: CHART_HEIGHT, pad: CHART_PAD });
  if (!chart) return null;

  const { points, paidY, boughtIndex, changePct } = chart;
  const lastIndex = points.length - 1;
  const right = width - CHART_PAD.right;
  const bought = boughtIndex !== undefined ? points[boughtIndex] : undefined;
  const shown = active !== null ? points[active] : undefined;
  const current = shown ?? points[lastIndex];
  const ranges = costRanges(data.weeks.length);
  const periods: { value?: number; label: string }[] = [
    ...ranges.map((m) => ({ value: m, label: t('months', { months: m }) })),
    { label: t('all') },
  ];

  const versusPaid = (total: number) => {
    const diff = Math.round((total - data.paid) * 100) / 100;
    if (diff === 0) return t('sameAsPaid');
    return diff > 0
      ? t('moreThanPaid', { amount: formatDenars(diff, locale) })
      : t('lessThanPaid', { amount: formatDenars(-diff, locale) });
  };

  const handleTouch = (e: GestureResponderEvent) => setActive(nearestPoint(points, e.nativeEvent.locationX));
  const handleStep = (e: AccessibilityActionEvent) => {
    const step = e.nativeEvent.actionName === 'increment' ? 1 : -1;
    setActive(Math.max(0, Math.min(lastIndex, (active ?? lastIndex) + step)));
  };
  const pickPeriod = (value?: number) => {
    setMonths(value);
    setActive(null);
  };

  return (
    <View className="gap-3 rounded-card border border-line p-4">
      <View className="gap-1">
        <Text accessibilityRole="header" className="text-base font-semibold text-foreground">
          {title}
        </Text>
        <View className="flex-row flex-wrap items-baseline gap-x-1.5">
          <Text
            className={`text-2xl font-semibold ${changePct > 0 ? 'text-danger' : changePct < 0 ? 'text-teal' : 'text-foreground'}`}
          >
            {formatPercent(changePct, locale)}
          </Text>
          <Text className="text-xs text-slate">{t('since', { from: formatLongDay(points[0].week, locale) })}</Text>
        </View>
      </View>

      {ranges.length > 0 ? (
        <View accessibilityLabel={t('period')} className="flex-row flex-wrap gap-2">
          {periods.map((period) => {
            const isSelected = period.value === months;
            return (
              <Pressable
                key={period.value ?? 'all'}
                accessibilityRole="button"
                accessibilityState={{ selected: isSelected }}
                hitSlop={8}
                onPress={() => pickPeriod(period.value)}
                className={`rounded-chip border px-2.5 py-1 ${isSelected ? 'border-teal bg-teal-soft' : 'border-line bg-surface active:opacity-70'}`}
              >
                <Text className={`text-xs ${isSelected ? 'font-medium text-teal' : 'text-ink-2'}`}>{period.label}</Text>
              </Pressable>
            );
          })}
        </View>
      ) : null}

      {/* the touched week, else the latest: above the plot, clear of the finger */}
      <View>
        <Text className="text-sm text-ink-2">
          <Text className="font-semibold text-foreground">{formatDenars(current.total, locale)}</Text>
          {` · ${versusPaid(current.total)}`}
        </Text>
        <Text className="text-xs text-slate">
          {t('weekOf', { day: formatLongDay(current.week, locale) })} ·{' '}
          {t('priced', { priced: current.priced, lines: data.lines })}
        </Text>
      </View>

      <View
        accessible
        accessibilityRole="adjustable"
        accessibilityLabel={title}
        accessibilityValue={{
          text: `${t('weekOf', { day: formatLongDay(current.week, locale) })}: ${formatDenars(current.total, locale)}, ${versusPaid(current.total)}`,
        }}
        accessibilityActions={[{ name: 'increment' }, { name: 'decrement' }]}
        onAccessibilityAction={handleStep}
        onLayout={(e) => setWidth(Math.round(e.nativeEvent.layout.width))}
        onStartShouldSetResponder={() => true}
        onMoveShouldSetResponder={() => true}
        onResponderTerminationRequest={() => true}
        onResponderGrant={handleTouch}
        onResponderMove={handleTouch}
        style={{ height: CHART_HEIGHT }}
      >
        {width > 0 ? (
          // the touches belong to the View, so locationX is always the plot's own
          <View pointerEvents="none">
            <Svg width={width} height={CHART_HEIGHT}>
              <Defs>
                <ClipPath id={`${id}dearer`}>
                  <Rect x={0} y={0} width={width} height={paidY} />
                </ClipPath>
                <ClipPath id={`${id}cheaper`}>
                  <Rect x={0} y={paidY} width={width} height={CHART_HEIGHT - paidY} />
                </ClipPath>
              </Defs>
              {chart.yTicks.map(({ value, y }) => (
                <G key={value}>
                  <Line x1={CHART_PAD.left} x2={right} y1={y} y2={y} stroke={line} strokeWidth={1} />
                  <SvgText x={CHART_PAD.left - 8} y={y + 4} textAnchor="end" fontSize={LABEL_SIZE} fill={slate}>
                    {formatDenars(value, locale)}
                  </SvgText>
                </G>
              ))}
              {chart.xTicks.map(({ week, x, anchor }) => (
                <SvgText key={week} x={x} y={CHART_HEIGHT - 6} textAnchor={anchor} fontSize={LABEL_SIZE} fill={slate}>
                  {formatShortMonth(week, locale)}
                </SvgText>
              ))}
              <Path d={chart.area} clipPath={`url(#${id}dearer)`} fill={danger} fillOpacity={TINT_OPACITY} />
              <Path d={chart.area} clipPath={`url(#${id}cheaper)`} fill={teal} fillOpacity={TINT_OPACITY} />
              <Line x1={CHART_PAD.left} x2={right} y1={paidY} y2={paidY} stroke={slate} strokeWidth={1.5} strokeDasharray="6 4" />
              <Path d={chart.line} fill="none" stroke={foreground} strokeWidth={2} strokeLinejoin="round" strokeLinecap="round" />
              <SvgText
                x={right}
                y={chart.isPaidLabelAbove ? paidY - 7 : paidY + 15}
                textAnchor="end"
                fontSize={LABEL_SIZE}
                fill={slate}
              >
                {t('paidLine', { amount: formatDenars(data.paid, locale) })}
              </SvgText>
              {bought ? (
                <G>
                  <Circle cx={bought.x} cy={bought.y} r={4.5} fill={background} stroke={foreground} strokeWidth={2} />
                  <SvgText
                    x={bought.x}
                    y={bought.y - 11}
                    textAnchor={bought.x - CHART_PAD.left < 24 ? 'start' : right - bought.x < 24 ? 'end' : 'middle'}
                    fontSize={LABEL_SIZE}
                    fill={foreground}
                  >
                    {t('bought')}
                  </SvgText>
                </G>
              ) : null}
              {shown ? (
                <Line x1={shown.x} x2={shown.x} y1={CHART_PAD.top} y2={CHART_HEIGHT - CHART_PAD.bottom} stroke={slate} strokeWidth={1} />
              ) : null}
              {shown || boughtIndex !== lastIndex ? (
                <Circle cx={current.x} cy={current.y} r={shown ? 5 : 4} fill={foreground} stroke={background} strokeWidth={2} />
              ) : null}
            </Svg>
          </View>
        ) : null}
      </View>

      <View className="flex-row flex-wrap gap-x-4 gap-y-1">
        {chart.hasDearer ? (
          <View className="flex-row items-center gap-1.5">
            <View className="h-3 w-3 rounded-chip border border-danger bg-danger-soft" />
            <Text className="text-xs text-ink-2">{t('dearer')}</Text>
          </View>
        ) : null}
        {chart.hasCheaper ? (
          <View className="flex-row items-center gap-1.5">
            <View className="h-3 w-3 rounded-chip border border-teal bg-teal-soft" />
            <Text className="text-xs text-ink-2">{t('cheaper')}</Text>
          </View>
        ) : null}
      </View>
      <InfoNote label={t('how')} text={t('note', { lines: data.lines })} />
    </View>
  );
};
