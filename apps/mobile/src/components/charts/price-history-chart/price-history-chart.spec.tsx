import type { IProductPriceHistory } from '@smetka/shared-types';
import { act, create, type ReactTestRenderer } from 'react-test-renderer';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { PriceHistoryChart } from './price-history-chart.component';

const api = vi.hoisted(() => ({ history: undefined as unknown }));

vi.mock('react-native', () => ({ Text: 'Text', View: 'View' }));
vi.mock('react-native-svg', () => ({ default: 'Svg', Circle: 'Circle', G: 'G', Line: 'Line', Path: 'Path', Text: 'SvgText' }));
vi.mock('nativewind', () => ({ useUnstableNativeVariable: (name: string) => name }));
vi.mock('use-intl', () => ({
  useTranslations: () => (key: string, values?: object) => (values ? `${key} ${Object.values(values).join(' ')}` : key),
}));
vi.mock('@/context/locale/useLocale.hook', () => ({ useLocale: () => ({ locale: 'en' }) }));
vi.mock('@/api/queries/landing/landing.queries', () => ({ useProductPriceHistoryQuery: () => ({ data: api.history }) }));
vi.mock('@/components/indicators/info-note/info-note.component', () => ({ InfoNote: 'InfoNote' }));
vi.mock('@/components/inputs/filter-chips/filter-chips.component', () => ({ FilterChips: 'FilterChips' }));

const chain = (id: string) => ({ id, slug: id, name: id.toUpperCase() });
const history: IProductPriceHistory = {
  day: '2026-12-30',
  chains: [
    { chain: chain('kam'), steps: [{ price: 60, from: '2026-12-01', to: '2026-12-20' }, { price: 70, from: '2026-12-21', to: '2026-12-30' }] },
    { chain: chain('vero'), steps: [{ price: 90, from: '2026-12-01', to: '2026-12-30' }] },
  ],
};

describe('PriceHistoryChart', () => {
  let tree: ReactTestRenderer;
  const show = () => act(() => void (tree = create(<PriceHistoryChart goldProductId="milk" />)));
  const all = (type: string) => tree.root.findAll((node) => (node.type as unknown) === type);
  const plot = () => all('View').find((v) => v.props.accessibilityRole === 'adjustable');
  const text = () => JSON.stringify(tree.toJSON());
  const lay = () => act(() => plot()?.props.onLayout({ nativeEvent: { layout: { width: 320 } } }));

  beforeEach(() => {
    api.history = history;
  });

  it('shows nothing without an answer or enough days', () => {
    api.history = undefined;
    show();
    expect(tree.toJSON()).toBeNull();
    api.history = { ...history, chains: [] };
    show();
    expect(tree.toJSON()).toBeNull();
  });

  it('draws the lowest price, today and its chain above it', () => {
    show();
    lay();
    expect(all('Path')).toHaveLength(1);
    expect(text()).toContain('70 den');
    expect(plot()?.props.accessibilityValue.text).toBe('30 December, 70 den, KAM');
  });

  it("draws a picked chain's line over the lowest, and back", () => {
    show();
    lay();
    act(() => all('FilterChips')[0].props.onChange('vero'));
    expect(all('Path')).toHaveLength(2);
    expect(plot()?.props.accessibilityValue.text).toBe('30 December, 90 den, lowestThen 70 den');
    act(() => all('FilterChips')[0].props.onChange(undefined));
    expect(all('Path')).toHaveLength(1);
  });

  it('reads the touched day', () => {
    show();
    lay();
    act(() => plot()?.props.onResponderGrant({ nativeEvent: { locationX: 0 } }));
    expect(plot()?.props.accessibilityValue.text).toBe('1 December, 60 den, KAM');
    act(() => plot()?.props.onAccessibilityAction({ nativeEvent: { actionName: 'increment' } }));
    expect(plot()?.props.accessibilityValue.text).toContain('2 December');
  });
});
