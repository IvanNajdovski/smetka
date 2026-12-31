import { ApiError } from '@smetka/api-client';
import type { ISpendingBreakdown } from '@smetka/shared-types';
import { act, create, type ReactTestRenderer } from 'react-test-renderer';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { SpendingBreakdownCard } from './spending-breakdown-card.component';

const api = vi.hoisted(() => ({ answer: {} as { data?: unknown; before?: unknown; error?: unknown }, months: [] as string[], push: vi.fn() }));

vi.mock('react-native', () => ({ Text: 'Text', View: 'View', Pressable: 'Pressable', PanResponder: { create: (handlers: object) => ({ panHandlers: handlers }) } }));
vi.mock('expo-image', () => ({ Image: 'Image' }));
vi.mock('react-native-svg', () => ({ default: 'Svg', Path: 'Path' }));
vi.mock('react-native-reanimated', () => {
  const entering = { duration: () => entering, delay: () => entering };
  return {
    default: { View: 'AnimatedView', createAnimatedComponent: (component: unknown) => component },
    Easing: { out: () => undefined, cubic: undefined, quad: undefined },
    FadeIn: entering,
    FadeInDown: entering,
    useSharedValue: (value: unknown) => ({ value }),
    useAnimatedStyle: (style: () => object) => style(),
    useAnimatedProps: (props: () => object) => props(),
    useReducedMotion: () => true,
    withTiming: (value: unknown) => value,
  };
});
vi.mock('expo-router', () => ({ router: { push: api.push } }));
vi.mock('nativewind', () => ({ useUnstableNativeVariable: (name: string) => name }));
vi.mock('use-intl', () => ({
  useTranslations: () => (key: string, values?: object) => (values ? `${key} ${Object.values(values).join(' ')}` : key),
}));
vi.mock('@/context/locale/useLocale.hook', () => ({ useLocale: () => ({ locale: 'en' }) }));
vi.mock('@/api/queries/receipts/receipts.queries', () => ({
  useSpendingBreakdownQuery: (month: string) => (api.months.push(month), api.answer),
}));
vi.mock('@/components/cards/month-compare-card/month-compare-card.component', () => ({ MonthCompareCard: 'MonthCompareCard' }));

const data: ISpendingBreakdown = {
  month: '2026-11',
  total: 1000,
  receiptCount: 4,
  chains: [
    { chain: { id: 'vero', name: 'Vero', slug: 'vero' }, total: 750, receiptCount: 3 },
    { chain: { id: 'kam', name: 'KAM', slug: 'kam' }, total: 250, receiptCount: 1 },
  ],
  departments: [
    { id: 'food', name: 'Храна', nameEn: 'Food', total: 600, subcategories: [{ id: 'bread', name: 'Леб', nameEn: 'Bread', total: 450 }] },
  ],
  uncategorized: 400,
};
const months = [
  { month: '2020-11', total: 1000, receiptCount: 4 },
  { month: '2020-09', total: 500, receiptCount: 2 },
];

describe('SpendingBreakdownCard', () => {
  let tree: ReactTestRenderer;
  const all = (type: string) => tree.root.findAll((node) => (node.type as unknown) === type);
  const text = () => all('Text').map((n) => [n.props.children].flat().join('')).join(' | ');
  const rows = () => all('Pressable').filter((p) => p.props.accessibilityRole === 'button' && p.props.accessibilityState?.selected !== undefined);
  const link = () => act(() => all('Pressable').filter((p) => p.props.accessibilityRole === 'link').at(-1)?.props.onPress());
  const tap = (label: string) => {
    const button = all('Pressable').find(
      (p) => p.props.accessibilityLabel === label || p.findAll((n) => (n.type as unknown) === 'Text' && n.props.children === label).length > 0,
    );
    if (!button) throw new Error(`no ${label}`);
    act(() => button.props.onPress({ nativeEvent: { locationX: 116, locationY: 116 } }));
  };

  beforeEach(() => {
    api.answer = { data };
    api.months = [];
    act(() => void (tree = create(<SpendingBreakdownCard months={months} />)));
  });

  it('opens on the last month with receipts, by market, the total in the middle', () => {
    expect(api.months.at(-1)).toBe('2020-11');
    expect(text()).toContain('spent | 1,000 den | receipts 4');
    expect(text()).toContain('Vero | 75% | 750 den');
  });

  it('shows a picked market’s share in the middle, and the total again on a second tap', () => {
    act(() => rows()[1].props.onPress());
    expect(text()).toContain('KAM | 25% | 250 den | marketReceipts KAM →');
    act(() => rows()[1].props.onPress());
    expect(text()).toContain('spent | 1,000 den');
  });

  it('opens a category’s subcategories and comes back', () => {
    tap('categories');
    expect(text()).toContain('Food | 60% | 600 den');
    expect(text()).toContain('unsorted | 40% | 400 den');
    tap('Food');
    expect(text()).toContain('Food | 600 den | ofMonth 60%');
    expect(text()).toContain('Bread | 75% | 450 den');
    tap('allCategories');
    expect(text()).toContain('spent | 1,000 den');
  });

  it('steps only through months with receipts', () => {
    tap('previousMonth');
    expect(api.months.at(-1)).toBe('2020-09');
  });

  it('falls back to the month’s total while the API has no split', () => {
    api.answer = { error: new ApiError(404, undefined) };
    act(() => void (tree = create(<SpendingBreakdownCard months={months} />)));
    expect(all('MonthCompareCard').length).toBe(1);
  });

  it('says a month didn’t load and keeps the way to the others', () => {
    api.answer = { error: new Error('offline') };
    act(() => void (tree = create(<SpendingBreakdownCard months={months} />)));
    expect(text()).toContain('loadError');
    tap('previousMonth');
    expect(api.months.at(-1)).toBe('2020-09');
  });

  it('compares with the month before, in all and part by part', () => {
    api.answer = { data, before: { ...data, total: 800, chains: [{ ...data.chains[1], total: 500 }] } };
    act(() => void (tree = create(<SpendingBreakdownCard months={months} />)));
    expect(text()).toContain('more 25 September 2020');
    act(() => rows()[1].props.onPress());
    expect(text()).toContain('less 50 September 2020');
    act(() => rows()[0].props.onPress());
    expect(text()).toContain('noneBefore 0 September 2020');
  });

  it('leads to what is behind a part', () => {
    act(() => rows()[1].props.onPress());
    link();
    expect(api.push).toHaveBeenLastCalledWith({
      pathname: '/spending-details',
      params: { month: '2020-11', title: 'KAM', what: 'receipts', chainId: 'kam' },
    });
    tap('categories');
    act(() => rows()[1].props.onPress());
    link();
    expect(api.push.mock.lastCall?.[0].params).toEqual({ month: '2020-11', title: 'unsorted', what: 'items' });
    act(() => rows()[0].props.onPress());
    act(() => rows()[0].props.onPress());
    link();
    expect(api.push.mock.lastCall?.[0].params).toMatchObject({ what: 'items', categoryId: 'bread' });
    // what sits on the department itself
    act(() => rows()[1].props.onPress());
    link();
    expect(api.push.mock.lastCall?.[0].params).toMatchObject({ what: 'items', categoryId: 'food' });
  });

  it('opens "other" and comes back', () => {
    const chains = [...'abcdefgh'].map((id, i) => ({ chain: { id, name: id, slug: id }, total: 200 - i, receiptCount: 1 }));
    api.answer = { data: { ...data, total: 1572, chains } };
    act(() => void (tree = create(<SpendingBreakdownCard months={months} />)));
    act(() => rows()[6].props.onPress());
    expect(text()).toContain('other | 387 den | ofMonth 25%');
    expect(rows().length).toBe(2);
    tap('allMarkets');
    expect(rows().length).toBe(7);
  });

  it('steps the month with a swipe over the ring', () => {
    const swipe = (dx: number) =>
      act(() => tree.root.findAll((n) => (n.type as unknown) === 'View' && n.props.onPanResponderRelease)[0].props.onPanResponderRelease({}, { dx, dy: 0 }));
    swipe(80);
    expect(api.months.at(-1)).toBe('2020-09');
    swipe(-80);
    expect(api.months.at(-1)).toBe('2020-11');
  });
});
