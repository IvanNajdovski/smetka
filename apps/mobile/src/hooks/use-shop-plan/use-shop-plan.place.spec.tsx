import { useEffect } from 'react';
import { act, create, type ReactTestRenderer } from 'react-test-renderer';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';

import { ContinueShopping } from '@/components/lists/continue-shopping/continue-shopping.component';

import { useShopPlan, type TShopPlanState } from './use-shop-plan.hook';

// "Near me" across trips: where the phone is now, except under a trip, which
// keeps the place it started from until it is closed, however it is closed

const phone = vi.hoisted(() => ({ at: { lat: 0, lng: 0 }, stored: new Map<string, unknown>(), deleteList: vi.fn(async () => undefined) }));
vi.mock('react-native', () => ({
  AppState: { addEventListener: () => ({ remove: () => undefined }) },
  Pressable: 'Pressable',
  Text: 'Text',
  View: 'View',
}));
vi.mock('expo-router', () => ({ router: {}, useFocusEffect: (effect: () => void) => useEffect(effect, [effect]) }));
vi.mock('use-intl', () => ({ useTranslations: () => (key: string) => key }));
vi.mock('@tanstack/react-query', () => ({ useQueryClient: () => ({}) }));
vi.mock('@/api/queries/shop/shop.queries', () => ({ SHOP_PLAN_QUERY_KEY: [], useShopPlanQuery: () => ({ failureCount: 0 }) }));
vi.mock('@/context/connection/useConnection.hook', () => ({ useConnection: () => ({ isOffline: false }) }));
vi.mock('@/hooks/use-debounce/use-debounce.hook', () => ({ useDebounce: (value: unknown) => value }));
const prefs = { settings: { loaded: true }, current: { place: { lat: 42.005, lng: 21.39, label: 'gps' } }, savePrefs: () => undefined };
vi.mock('@/hooks/use-shop-prefs/use-shop-prefs.hook', () => ({ useShopPrefs: () => prefs }));
vi.mock('@/components/cards/end-shopping-card/end-shopping-card.component', () => ({ EndShoppingCard: 'EndShoppingCard' }));
vi.mock('@/components/icons/app-icon/app-icon.component', () => ({ AppIcon: 'AppIcon' }));
vi.mock('@/context/shopping-list/useShoppingList.hook', () => ({
  useShoppingList: () => ({ trip: { id: 'trip', items: [{ checked: false }] }, deleteList: phone.deleteList }),
}));
vi.mock('@/utils/services/location.services', () => ({
  LocationResultEnum: { Ok: 'ok', Denied: 'denied', Failed: 'failed' },
  LocationServices: { askOnce: async () => undefined, getPositionIfAllowed: async () => ({ status: 'ok', ...phone.at }) },
}));
vi.mock('@/utils/services/storage.services', () => ({
  StorageServices: {
    get: async (key: string) => phone.stored.get(key),
    set: async (key: string, value: unknown) => void phone.stored.set(key, value),
    delete: async (key: string) => void phone.stored.delete(key),
  },
}));

const KARPOS = { lat: 42.005, lng: 21.39 };
const BITOLA = { lat: 41.03, lng: 21.33 };
const none: never[] = [];
let app: ReactTestRenderer | undefined;
let shop: TShopPlanState;
const Probe = ({ onTrip }: { onTrip: boolean }) => {
  // eslint-disable-next-line react-hooks/globals
  shop = useShopPlan(none, true, none, onTrip, onTrip);
  return null;
};
const open = (onTrip: boolean) => act(async () => void (app = create(<Probe onTrip={onTrip} />)));
const close = () => act(async () => app?.unmount());

beforeEach(() => {
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
  phone.stored.clear();
  phone.at = KARPOS;
});
afterEach(close);

const startTripAndMove = async () => {
  await open(false);
  await act(async () => shop.holdPlace());
  await close();
  phone.at = BITOLA;
};

it('a trip under way stays where it started', async () => {
  await startTripAndMove();
  await open(true);
  expect(shop.place).toMatchObject(KARPOS);
});

it("closed with the banner's ✕, the next shopping is where the phone is now", async () => {
  await startTripAndMove();
  await act(async () => void (app = create(<ContinueShopping />)));
  const [, cross] = app!.root.findAllByType('Pressable' as never);
  await act(async () => cross.props.onPress());
  await act(async () => app!.root.findByType('EndShoppingCard' as never).props.onEnd());
  expect(phone.deleteList).toHaveBeenCalledWith('trip');
  expect(phone.stored.size).toBe(0);
  await close();
  await open(true);
  expect(shop.place).toMatchObject(BITOLA);
});

it('closed elsewhere (the website): a new one plans and starts from where the phone is now', async () => {
  await startTripAndMove();
  await open(false);
  expect(shop.place).toMatchObject(BITOLA);
  await act(async () => shop.holdPlace());
  await act(async () => app!.update(<Probe onTrip />));
  expect(shop.place).toMatchObject(BITOLA);
});
