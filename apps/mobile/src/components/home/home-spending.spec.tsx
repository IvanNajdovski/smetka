import { act, create, type ReactTestRenderer } from 'react-test-renderer';
import { describe, expect, it, vi } from 'vitest';

import { HomeSpending } from './home-spending';

const state = vi.hoisted(() => ({ auth: {} as object, receipts: {} as object, enabled: false, push: vi.fn(), navigate: vi.fn() }));

vi.mock('react-native', () => ({ Text: 'Text', View: 'View' }));
vi.mock('expo-router', () => ({ router: { push: state.push, navigate: state.navigate } }));
vi.mock('use-intl', () => ({ useTranslations: () => (key: string) => key.split('.').at(-1) }));
vi.mock('@/context/auth/useAuth.hook', () => ({ useAuth: () => state.auth }));
vi.mock('@/api/queries/receipts/receipts.queries', () => ({
  useReceiptsInfiniteQuery: (enabled: boolean) => ((state.enabled = enabled), state.receipts),
}));
vi.mock('@/components/buttons/action-button/action-button.component', () => ({ ActionButton: 'ActionButton' }));
vi.mock('@/components/inputs/form-banner/form-banner.component', () => ({ FormBanner: 'FormBanner' }));
vi.mock('@/components/indicators/account-error/account-error.component', () => ({ AccountError: 'AccountError' }));
vi.mock('@/components/cards/spending-breakdown-card/spending-breakdown-card.component', () => ({
  SpendingBreakdownCard: 'SpendingBreakdownCard',
}));

const SIGNED_IN = { isAuthenticated: true, isUserFailed: false };
const month = { month: '2026-12', total: 100, receiptCount: 1 };

const render = (auth: object, spending: object, receipts: object = {}) => {
  Object.assign(state, { auth, receipts });
  let tree!: ReactTestRenderer;
  act(() => void (tree = create(<HomeSpending spending={{ isError: false, refetch: vi.fn(), ...spending } as never} />)));
  const all = (type: string) => tree.root.findAll((n) => (n.type as unknown) === type);
  return {
    all,
    texts: all('Text').map((n) => n.props.children),
    press: (label: string) => act(() => all('ActionButton').find((b) => b.props.label === label)?.props.onPress()),
  };
};

describe('HomeSpending', () => {
  it('shows the spending once there is some, without asking for the receipts', () => {
    expect(render(SIGNED_IN, { data: { months: [month] } }).all('SpendingBreakdownCard').length).toBe(1);
    expect(state.enabled).toBe(false);
  });

  it('invites to sign in, or to scan the first receipt', () => {
    const out = render({ isAuthenticated: false, isUserFailed: false }, {});
    out.press('signInAction');
    expect(state.push).toHaveBeenLastCalledWith('/login');
    const none = render(SIGNED_IN, { data: { months: [] } }, { data: { pages: [{ items: [] }] } });
    expect(none.texts).toContain('scanTitle');
    none.press('scanAction');
    expect(state.push).toHaveBeenLastCalledWith('/capture');
  });

  it('says why scanned receipts don’t count instead of asking for the first one', () => {
    const { texts, press } = render(SIGNED_IN, { data: { months: [] } }, { data: { pages: [{ items: [{}] }] } });
    expect(texts).toEqual(['uncountedTitle', 'uncountedText']);
    press('seeReceipts');
    expect(state.navigate).toHaveBeenLastCalledWith('/receipts');
  });

  it('doesn’t flash an invitation while it isn’t known', () => {
    expect(render(SIGNED_IN, {}).texts).toEqual([]);
    expect(render(SIGNED_IN, { data: { months: [] } }, { isLoading: true }).texts).toEqual([]);
  });

  it('offers a retry when the spending or the account didn’t load', () => {
    const refetch = vi.fn();
    const { all, press } = render(SIGNED_IN, { isError: true, refetch });
    expect(all('FormBanner').length).toBe(1);
    press('retry');
    expect(refetch).toHaveBeenCalled();
    expect(render({ isAuthenticated: false, isUserFailed: true }, {}).all('AccountError').length).toBe(1);
  });
});
