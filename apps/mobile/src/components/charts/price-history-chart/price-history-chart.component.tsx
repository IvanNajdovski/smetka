import { buildPriceHistoryChart, nearestPoint } from '@smetka/api-client';
import { useUnstableNativeVariable } from 'nativewind';
import { useState } from 'react';
import type { AccessibilityActionEvent, GestureResponderEvent } from 'react-native';
import { Text, View } from 'react-native';
import Svg, { Circle, G, Line, Path, Text as SvgText } from 'react-native-svg';
import { useTranslations } from 'use-intl';

import { useProductPriceHistoryQuery } from '@/api/queries/landing/landing.queries';
import { InfoNote } from '@/components/indicators/info-note/info-note.component';
import { FilterChips } from '@/components/inputs/filter-chips/filter-chips.component';
import { useLocale } from '@/context/locale/useLocale.hook';
import { formatDenars, formatLongDay, formatShortMonth } from '@/utils/helpers/format.helpers';

import { HISTORY_HEIGHT, HISTORY_LABEL_SIZE, HISTORY_PAD } from './price-history-chart.constants';
import type { IPriceHistoryChartProps, THistoryToken } from './price-history-chart.types';

// SVG shapes take colors as props, so read the theme tokens
const useToken = (name: THistoryToken): string => String(useUnstableNativeVariable(`--${name}`) ?? '');

// apps/web's price history graph: the lowest price at any chain day by day,
// in steps; a chain's chip draws that chain's own line, with the lowest
// dashed behind it. Touch or drag sideways to read a day above the plot; a
// vertical drag still scrolls. Nothing until it has two weeks of prices (or
// while the API doesn't know the route yet).
export const PriceHistoryChart = ({ goldProductId }: IPriceHistoryChartProps) => {
  const { locale } = useLocale();
  const t = useTranslations('PriceHistory');
  const { data } = useProductPriceHistoryQuery(goldProductId);
  const [width, setWidth] = useState(0);
  const [active, setActive] = useState<number | null>(null);
  const [chainId, setChainId] = useState<string>();
  const slate = useToken('slate');
  const line = useToken('line');
  const surface = useToken('surface');
  const teal = useToken('teal');

  // laid out once the width is known; the text on top doesn't need it
  const chart = data
    ? buildPriceHistoryChart(data, chainId, { width: width || 320, height: HISTORY_HEIGHT, pad: HISTORY_PAD })
    : undefined;
  if (!data || !chart) return null;

  const { points, low, high } = chart;
  const lastIndex = points.length - 1;
  const right = width - HISTORY_PAD.right;
  const picked = data.chains.find((c) => c.chain.id === chainId)?.chain;
  const shown = active !== null ? points[active] : undefined;
  const current = shown ?? points[lastIndex];
  const currentPrice = current.price === undefined ? t('noPrice') : formatDenars(current.price, locale);
  // a picked chain is named by its chip; what's worth saying is how it compares
  const currentNote = picked
    ? current.lowest !== undefined && current.lowest !== current.price
      ? t('lowestThen', { price: formatDenars(current.lowest, locale) })
      : ''
    : current.chains.map((c) => c.name).join(', ');

  const handlePick = (value?: string) => {
    setChainId(value);
    setActive(null);
  };
  const handleTouch = (e: GestureResponderEvent) => setActive(nearestPoint(points, e.nativeEvent.locationX));
  const handleStep = (e: AccessibilityActionEvent) => {
    const step = e.nativeEvent.actionName === 'increment' ? 1 : -1;
    setActive(Math.max(0, Math.min(lastIndex, (active ?? lastIndex) + step)));
  };

  return (
    <View className="gap-3 rounded-card border border-line bg-surface p-4">
      <View className="gap-1">
        <Text accessibilityRole="header" className="text-base font-semibold text-foreground">
          {t('title')}
        </Text>
        <Text className="text-sm text-slate">
          {low.price === high.price
            ? t('unchanged', { price: formatDenars(low.price, locale), from: formatLongDay(points[0].day, locale) })
            : t('range', {
                low: formatDenars(low.price, locale),
                lowDay: formatLongDay(low.day, locale),
                high: formatDenars(high.price, locale),
                highDay: formatLongDay(high.day, locale),
              })}
        </Text>
      </View>

      {data.chains.length > 1 ? (
        // out to the card's edges, so the row scrolls under them
        <View className="-mx-4">
          <FilterChips
            isSmall
            label={t('choose')}
            value={chainId}
            onChange={handlePick}
            options={[{ label: t('lowest') }, ...data.chains.map(({ chain }) => ({ value: chain.id, label: chain.name }))]}
          />
        </View>
      ) : null}

      {/* the touched day, else the latest: above the plot, clear of the finger */}
      <View>
        <Text numberOfLines={1} className="text-sm text-ink-2">
          <Text className="font-semibold text-foreground">{currentPrice}</Text>
          {currentNote ? ` · ${currentNote}` : ''}
        </Text>
        <Text className="text-xs text-slate">{formatLongDay(current.day, locale)}</Text>
      </View>

      <View
        accessible
        accessibilityRole="adjustable"
        accessibilityLabel={picked ? `${t('title')}: ${picked.name}` : t('title')}
        accessibilityValue={{ text: [formatLongDay(current.day, locale), currentPrice, currentNote].filter(Boolean).join(', ') }}
        accessibilityActions={[{ name: 'increment' }, { name: 'decrement' }]}
        onAccessibilityAction={handleStep}
        onLayout={(e) => setWidth(Math.round(e.nativeEvent.layout.width))}
        onStartShouldSetResponder={() => true}
        onMoveShouldSetResponder={() => true}
        onResponderTerminationRequest={() => true}
        onResponderGrant={handleTouch}
        onResponderMove={handleTouch}
        style={{ height: HISTORY_HEIGHT }}
      >
        {width > 0 ? (
          // the touches belong to the View, so locationX is always the plot's own
          <View pointerEvents="none">
            <Svg width={width} height={HISTORY_HEIGHT}>
              {chart.yTicks.map(({ value, y }) => (
                <G key={value}>
                  <Line x1={HISTORY_PAD.left} x2={right} y1={y} y2={y} stroke={line} strokeWidth={1} />
                  <SvgText x={HISTORY_PAD.left - 8} y={y + 4} textAnchor="end" fontSize={HISTORY_LABEL_SIZE} fill={slate}>
                    {formatDenars(value, locale)}
                  </SvgText>
                </G>
              ))}
              {chart.xTicks.map(({ day, x, anchor }) => (
                <SvgText key={day} x={x} y={HISTORY_HEIGHT - 6} textAnchor={anchor} fontSize={HISTORY_LABEL_SIZE} fill={slate}>
                  {formatShortMonth(day, locale)}
                </SvgText>
              ))}
              {chart.lowestLine ? (
                <Path d={chart.lowestLine} fill="none" stroke={slate} strokeWidth={1.5} strokeDasharray="4 4" />
              ) : null}
              <Path d={chart.line} fill="none" stroke={teal} strokeWidth={2} strokeLinejoin="round" strokeLinecap="round" />
              {shown ? (
                <Line x1={shown.x} x2={shown.x} y1={HISTORY_PAD.top} y2={HISTORY_HEIGHT - HISTORY_PAD.bottom} stroke={slate} strokeWidth={1} />
              ) : null}
              {current.y !== undefined ? (
                <Circle cx={current.x} cy={current.y} r={shown ? 5 : 4} fill={teal} stroke={surface} strokeWidth={2} />
              ) : null}
            </Svg>
          </View>
        ) : null}
      </View>

      {picked ? (
        <View className="flex-row flex-wrap gap-x-4 gap-y-1">
          <View className="flex-row items-center gap-1.5">
            <View className="h-0.5 w-4 bg-teal" />
            <Text className="text-xs text-ink-2">{picked.name}</Text>
          </View>
          <View className="flex-row items-center gap-1.5">
            <View className="flex-row gap-0.5">
              <View className="h-0.5 w-1.5 bg-slate" />
              <View className="h-0.5 w-1.5 bg-slate" />
            </View>
            <Text className="text-xs text-ink-2">{t('lowest')}</Text>
          </View>
        </View>
      ) : null}
      <InfoNote label={t('how')} text={t('note')} />
    </View>
  );
};
