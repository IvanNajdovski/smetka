import { ApiError } from '@smetka/api-client';
import { router } from 'expo-router';
import { useState } from 'react';
import { PanResponder, Pressable, Text, View } from 'react-native';
import Animated, { FadeIn, FadeInDown } from 'react-native-reanimated';
import { useTranslations } from 'use-intl';

import { useSpendingBreakdownQuery } from '@/api/queries/receipts/receipts.queries';
import { MonthCompareCard } from '@/components/cards/month-compare-card/month-compare-card.component';
import { RING_MOVE_MS } from '@/components/charts/spending-ring/spending-ring.constants';
import { SpendingRing } from '@/components/charts/spending-ring/spending-ring.component';
import { buildSpendingSlices, formatShare, OTHER_ID, restParts, sliceSpan } from '@/components/charts/spending-ring/spending-ring.helpers';
import { MonthStepButton } from '@/components/buttons/month-step-button/month-step-button.component';
import { AppIcon } from '@/components/icons/app-icon/app-icon.component';
import { AppIconEnum } from '@/components/icons/app-icon/app-icon.types';
import { SpendingRingSkeleton } from '@/components/indicators/spending-ring-skeleton/spending-ring-skeleton.component';
import { FormBanner } from '@/components/inputs/form-banner/form-banner.component';
import { ActionButton } from '@/components/buttons/action-button/action-button.component';
import { SegmentedControl } from '@/components/inputs/segmented-control/segmented-control.component';
import { SectionHeader } from '@/components/layouts/section-header/section-header.component';
import { SpendingSliceRow } from '@/components/lists/spending-slice-row/spending-slice-row.component';
import { useLocale } from '@/context/locale/useLocale.hook';
import { useCountUp } from '@/hooks/use-count-up/use-count-up.hook';
import { formatDenars, formatMonth } from '@/utils/helpers/format.helpers';
import { compareMonths, monthKey } from '@/utils/helpers/home.helpers';
import { localName } from '@/utils/helpers/locale-name.helpers';

import { spendingChange, spendingParts, UNKNOWN_ID, UNSORTED_ID } from './spending-breakdown-card.helpers';
import { SpendingSplitEnum, type ISpendingBreakdownCardProps, type ISpendingView } from './spending-breakdown-card.types';

// Home's first card: a month's spending as a rounded-square ring, by market
// or by category. The middle has the month's total; a picked part shows its
// share there, how it changed since the month before and the way to what's
// behind it. A tapped category unfolds into its subcategories, "other" into
// what it adds up. A swipe over the ring steps the month.
export const SpendingBreakdownCard = ({ months }: ISpendingBreakdownCardProps) => {
  const { locale } = useLocale();
  const t = useTranslations('HomeSpending');
  const tHome = useTranslations('Home');
  const tSearch = useTranslations('Search');

  // the months that have receipts, newest first: this one, or the last there was
  const keys = months.map((m) => m.month).sort().reverse();
  const current = monthKey(new Date());
  const [month, setMonth] = useState(keys.includes(current) ? current : keys[0]);
  const [split, setSplit] = useState(SpendingSplitEnum.Markets);
  // empty: the whole month
  const [path, setPath] = useState<ISpendingView[]>([]);
  const [selectedId, setSelectedId] = useState<string>();
  const view = path.at(-1);
  const rest = view?.rest ?? 0;

  const index = keys.indexOf(month);
  const beforeMonth: string | undefined = keys[index + 1];
  const isRunning = month === current;
  const { data, before, error, isPlaceholderData, refetch } = useSpendingBreakdownQuery(
    month,
    beforeMonth,
    isRunning ? new Date().getDate() : undefined,
  );

  const department = split === SpendingSplitEnum.Categories ? data?.departments.find((d) => d.id === view?.departmentId) : undefined;
  const labels = { unsorted: t('unsorted'), unknownMarket: t('unknownMarket'), other: t('other') };
  const parts = data ? restParts(spendingParts(data, split, department?.id, locale, labels), rest) : [];
  const total = rest > 0 ? parts.reduce((sum, p) => sum + p.amount, 0) : (department?.total ?? data?.total ?? 0);
  const shownTotal = useCountUp(total, RING_MOVE_MS);

  const reset = () => {
    setPath([]);
    setSelectedId(undefined);
  };
  const handleMonth = (next?: string) => {
    if (!next) return;
    setMonth(next);
    reset();
  };
  const swipe = PanResponder.create({
    onMoveShouldSetPanResponder: (_, g) => Math.abs(g.dx) > 16 && Math.abs(g.dx) > 2 * Math.abs(g.dy),
    onPanResponderRelease: (_, g) => {
      // the months lie side by side, the newest on the right
      if (Math.abs(g.dx) > 40) handleMonth(keys[g.dx > 0 ? index + 1 : index - 1]);
    },
  });

  // an API older than the split: the month's total still shows
  if (error instanceof ApiError && error.status === 404) return <MonthCompareCard comparison={compareMonths(months, new Date())} />;

  const slices = buildSpendingSlices(parts, t('other'));
  const departments = new Set(split === SpendingSplitEnum.Categories && !department ? data?.departments.map((d) => d.id) : []);
  const selected = slices.find((s) => s.id === selectedId);
  const money = (amount: number) => formatDenars(Math.round(amount), locale);

  const handleSplit = (next: SpendingSplitEnum) => {
    setSplit(next);
    reset();
  };
  const handleBack = () => {
    setPath(path.slice(0, -1).map(({ from: _, ...v }) => v));
    setSelectedId(undefined);
  };
  const handlePick = (id?: string) => {
    if (id && (id === OTHER_ID || departments.has(id))) {
      const from = sliceSpan(slices, id);
      setPath([...path, id === OTHER_ID ? { departmentId: department?.id, rest: rest + 1, from } : { departmentId: id, rest: 0, from }]);
      setSelectedId(undefined);
      return;
    }
    setSelectedId(id === selectedId ? undefined : id);
  };

  // "other" adds up different parts every month, so it isn't compared
  const comparedAmount = !before
    ? undefined
    : selected
      ? (spendingParts(before, split, department?.id, locale, labels).find((p) => p.id === selected.id)?.amount ?? 0)
      : rest > 0
        ? undefined
        : department
          ? (before.departments.find((d) => d.id === department.id)?.total ?? 0)
          : before.total;
  const change = comparedAmount === undefined ? undefined : spendingChange(selected?.amount ?? total, comparedAmount);

  const open = (title: string, params: { what: 'receipts' | 'items'; chainId?: string; categoryId?: string }) => ({
    title,
    onPress: () => router.push({ pathname: '/spending-details', params: { month, title: selected?.label ?? t('title'), ...params } }),
  });
  const behind = selected
    ? split === SpendingSplitEnum.Markets
      ? selected.id === UNKNOWN_ID
        ? undefined
        : open(t('marketReceipts', { market: selected.label }), { what: 'receipts', chainId: selected.id })
      : selected.id !== UNSORTED_ID
        ? open(t('products'), { what: 'items', categoryId: selected.id })
        : department
          ? // products that sit on the category itself
            open(t('products'), { what: 'items', categoryId: department.id })
          : open(t('sortLines'), { what: 'items' })
    : path.length
      ? undefined
      : open(t('monthReceipts'), { what: 'receipts' });
  const backLabel = path.length > 1 ? t('back') : split === SpendingSplitEnum.Markets ? t('allMarkets') : t('allCategories');
  const logos = new Map(split === SpendingSplitEnum.Markets ? data?.chains.map((c) => [c.chain?.id, c.chain]) : []);

  const middle = selected
    ? { top: selected.label, big: formatShare(selected.share), under: money(selected.amount) }
    : path.length && data
      ? {
          top: rest > 0 || !department ? t('other') : localName(locale, { mk: department.name, en: department.nameEn, sq: department.nameSq }),
          big: money(shownTotal),
          under: t('ofMonth', { pct: formatShare(total / data.total) }),
        }
      : { top: t('spent'), big: money(shownTotal), under: t('receipts', { count: data?.receiptCount ?? 0 }) };

  return (
    <View className="gap-4">
      <SectionHeader title={t('title')} action={{ label: tHome('viewSpending'), onPress: () => router.push('/spending') }} />
      <View className="gap-4 rounded-card border border-line bg-surface p-4">
        <View className="flex-row items-center justify-between">
          <MonthStepButton label={t('previousMonth')} icon={AppIconEnum.ChevronLeft} to={keys[index + 1]} onPress={handleMonth} />
          <Text accessibilityLiveRegion="polite" className="text-base font-semibold text-foreground">
            {formatMonth(month, locale)}
          </Text>
          <MonthStepButton label={t('nextMonth')} icon={AppIconEnum.ChevronRight} to={keys[index - 1]} onPress={handleMonth} />
        </View>
        <SegmentedControl
          label={t('by')}
          value={split}
          onChange={handleSplit}
          options={[
            { value: SpendingSplitEnum.Markets, label: t('markets') },
            { value: SpendingSplitEnum.Categories, label: t('categories') },
          ]}
        />
        {data ? (
          <View className={`gap-4 ${isPlaceholderData ? 'opacity-50' : ''}`}>
            {path.length ? (
              <Animated.View entering={FadeIn.duration(160)}>
                <Pressable accessibilityRole="button" hitSlop={10} onPress={handleBack} className="flex-row items-center gap-1 self-start active:opacity-60">
                  <AppIcon name={AppIconEnum.ChevronLeft} size={16} token="teal" />
                  <Text className="text-sm font-medium text-teal">{backLabel}</Text>
                </Pressable>
              </Animated.View>
            ) : null}
            <View {...swipe.panHandlers}>
              <SpendingRing
                slices={slices}
                from={view?.from}
                selectedId={selected?.id}
                onPick={handlePick}
                label={t('ring', { title: middle.top, parts: slices.map((s) => `${s.label} ${formatShare(s.share)}`).join(', ') })}
              >
                <Text numberOfLines={2} className="text-center text-sm text-slate">{middle.top}</Text>
                <Text numberOfLines={1} adjustsFontSizeToFit className="text-center text-3xl font-semibold text-foreground">
                  {middle.big}
                </Text>
                <Text className="text-center text-sm text-slate">{middle.under}</Text>
              </SpendingRing>
            </View>
            {/* a height of its own, so a tap doesn't move the rows under the finger */}
            <View className="min-h-16 items-center justify-center gap-1">
              {change && beforeMonth ? (
                <Text accessibilityLiveRegion="polite" className="text-center text-sm text-slate">
                  {t(isRunning ? `${change.key}SoFar` : change.key, { pct: change.pct, month: formatMonth(beforeMonth, locale) })}
                </Text>
              ) : null}
              {behind ? (
                <Pressable accessibilityRole="link" hitSlop={8} onPress={behind.onPress} className="py-1 active:opacity-60">
                  <Text className="text-center text-sm font-medium text-teal">{behind.title} →</Text>
                </Pressable>
              ) : selected ? null : (
                <Text className="text-center text-sm text-slate">{t('tapPart')}</Text>
              )}
            </View>
            <View>
              {slices.map((slice, i) => (
                // each row a moment after the one above, all in within a fifth of a second or so
                <Animated.View key={`${split}-${department?.id}-${rest}-${slice.id}`} entering={FadeInDown.duration(180).delay(i * 20)}>
                  <SpendingSliceRow
                    slice={slice}
                    isSelected={slice.id === selected?.id}
                    chain={logos.get(slice.id)}
                    opens={slice.id === OTHER_ID || departments.has(slice.id)}
                    onPress={() => handlePick(slice.id)}
                  />
                </Animated.View>
              ))}
            </View>
          </View>
        ) : error ? (
          <View className="gap-3">
            <FormBanner tone="error">{t('loadError')}</FormBanner>
            <ActionButton label={tSearch('retry')} variant="secondary" onPress={() => void refetch()} />
          </View>
        ) : (
          <SpendingRingSkeleton />
        )}
      </View>
    </View>
  );
};
