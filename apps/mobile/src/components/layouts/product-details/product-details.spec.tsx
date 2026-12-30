import type { ILandingCompareProduct, IProductPage } from '@smetka/shared-types';
import { act, create, type ReactTestRenderer } from 'react-test-renderer';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { ProductDetails } from './product-details.component';

// The real page with its requests and drawing parts replaced: what is shown,
// and in what order, while the page's own request waits, fails or answers

const api = vi.hoisted(() => ({
  page: {} as Record<string, unknown>,
  redirect: {} as Record<string, unknown>,
  cheaper: [] as { goldProductId: string }[],
  similar: [] as { goldProductId: string }[],
  check: undefined as unknown,
  replaced: [] as unknown[],
}));

vi.mock('react-native', () => ({ ScrollView: 'ScrollView', Text: 'Text', View: 'View' }));
vi.mock('expo-router', () => ({ router: { replace: (to: unknown) => api.replaced.push(to), push: vi.fn() } }));
vi.mock('use-intl', () => ({
  useTranslations: () => (key: string, values?: object) => (values ? `${key} ${Object.values(values).join(' ')}` : key),
}));
vi.mock('@tanstack/react-query', () => ({ useQueryClient: () => ({ setQueryData: vi.fn() }) }));
vi.mock('@/context/locale/useLocale.hook', () => ({ useLocale: () => ({ locale: 'en' }) }));
vi.mock('@/utils/helpers/error.helpers', () => ({
  ErrorHelpers: { isMissing: (error?: { status: number }) => error?.status === 404 },
}));
vi.mock('@/api/queries/landing/landing.queries', () => ({
  useProductPageQuery: () => api.page,
  useProductRedirectQuery: () => api.redirect,
  useProductStoresQuery: () => ({}),
  useProductPriceCheckQuery: () => ({ data: { check: api.check } }),
  useCheaperQuery: () => ({ data: { items: api.cheaper } }),
  useSimilarQuery: () => ({ data: { items: api.similar } }),
}));
vi.mock('@/components/buttons/product-actions/product-actions.component', () => ({
  ProductActions: ({ children }: { children: React.ReactNode }) => children,
}));
vi.mock('@/components/buttons/action-button/action-button.component', () => ({ ActionButton: 'ActionButton' }));
vi.mock('@/components/cards/chain-offer-card/chain-offer-card.component', () => ({ ChainOfferCard: 'ChainOfferCard' }));
vi.mock('@/components/cards/price-check-card/price-check-card.component', () => ({ PriceCheckCard: 'PriceCheckCard' }));
vi.mock('@/components/charts/price-history-chart/price-history-chart.component', () => ({ PriceHistoryChart: 'PriceHistoryChart' }));
vi.mock('@/components/carousels/image-gallery/image-gallery.component', () => ({ ImageGallery: 'ImageGallery' }));
vi.mock('@/components/carousels/product-tile-row/product-tile-row.component', () => ({ ProductTileRow: 'ProductTileRow' }));
vi.mock('@/components/indicators/diet-badges/diet-badges.component', () => ({ DietBadges: 'DietBadges' }));
vi.mock('@/components/indicators/offline-notice/offline-notice.component', () => ({ OfflineNotice: 'OfflineNotice' }));
vi.mock('@/components/indicators/screen-loader/screen-loader.component', () => ({ ScreenLoader: 'ScreenLoader' }));
vi.mock('@/components/inputs/form-banner/form-banner.component', () => ({ FormBanner: 'FormBanner' }));

const kam = { id: 'kam', slug: 'kam', name: 'KAM' };
const vero = { id: 'vero', slug: 'vero', name: 'Vero' };
const zegin = { id: 'zegin', slug: 'zegin', name: 'Zegin' };
const listed: ILandingCompareProduct = {
  goldProductId: 'milk',
  name: 'Битолско млеко 1л',
  nameEn: 'Bitolsko Milk 1l',
  imageUrls: ['milk.webp'],
  price: 64,
  marketPrice: 72,
  chain: kam,
  chainsSelling: 2,
  offers: [
    { chain: kam, price: 64 },
    { chain: vero, price: 82 },
  ],
};
const page: IProductPage = { goldProductId: 'milk', name: listed.name, imageUrls: [], offers: listed.offers };

describe('ProductDetails', () => {
  let tree: ReactTestRenderer;
  const show = (props: Partial<React.ComponentProps<typeof ProductDetails>> = {}) =>
    act(() => void (tree = create(<ProductDetails goldProductId="milk" {...props} />)));
  /** the drawn parts by name, in the order they come */
  const parts = () => tree.root.findAll((node) => typeof node.type === 'string').map((node) => node.type as string);
  const has = (part: string) => parts().includes(part);
  const text = () => JSON.stringify(tree.toJSON());

  beforeEach(() => {
    Object.assign(api, {
      page: { data: page },
      redirect: {},
      cheaper: [],
      similar: [],
      check: undefined,
      replaced: [],
    });
  });

  it("shows the scanned product and every chain's price while the page loads", () => {
    api.page = { isLoading: true };
    show({ listed });
    expect(has('ScreenLoader')).toBe(false);
    expect(has('ImageGallery')).toBe(true);
    expect(text()).toContain('Bitolsko Milk 1l');
    expect(parts().filter((part) => part === 'ChainOfferCard')).toHaveLength(2);
  });

  it('keeps it when the page fails, with a way to try again', () => {
    const refetch = vi.fn();
    api.page = { isError: true, error: { status: 500 }, refetch };
    show({ listed });
    expect(parts().filter((part) => part === 'ChainOfferCard')).toHaveLength(2);
    expect(has('FormBanner')).toBe(true);
    act(() => tree.root.findByType('ActionButton' as never).props.onPress());
    expect(refetch).toHaveBeenCalled();
  });

  it('without a listed product, waits and says so when it fails', () => {
    api.page = { isLoading: true };
    show();
    expect(parts()).toEqual(['ScreenLoader']);
    api.page = { isError: true, error: { status: 500 } };
    show();
    expect(has('FormBanner')).toBe(true);
    expect(has('ChainOfferCard')).toBe(false);
  });

  it('names the cheapest confirmed price, never a short-dated one', () => {
    api.page = { data: { ...page, offers: [{ chain: zegin, price: 40, shortDated: {} }, ...listed.offers] } };
    show();
    expect(text()).toContain('ProductPage.cheapestAt KAM');
    expect(text()).not.toContain('ProductPage.cheapestAt Zegin');
  });

  it("puts the chains' prices before the price history, the similar products last", () => {
    api.check = { price: 64, low: 60, high: 90, usual: 70, days: 30 };
    api.cheaper = [{ goldProductId: 'a' }];
    api.similar = [{ goldProductId: 'a' }, { goldProductId: 'b' }];
    show();
    const order = parts().filter((part) => ['ChainOfferCard', 'PriceCheckCard', 'PriceHistoryChart', 'ProductTileRow'].includes(part));
    expect(order).toEqual(['ChainOfferCard', 'ChainOfferCard', 'PriceCheckCard', 'PriceHistoryChart', 'ProductTileRow', 'ProductTileRow']);
    // whole, in the server's order (the same product first), also when some are cheaper
    const similar = tree.root.findAllByType('ProductTileRow' as never)[1];
    expect(similar?.props.products).toEqual([{ goldProductId: 'a' }, { goldProductId: 'b' }]);
  });

  it('a merged product stays on the scanner, and opens its page elsewhere', () => {
    api.page = { isError: true, error: { status: 404 } };
    api.redirect = { data: { goldProductId: 'new-milk' } };
    const onMerged = vi.fn();
    show({ listed, onMerged });
    expect(onMerged).toHaveBeenCalledWith('new-milk');
    expect(api.replaced).toEqual([]);
    show();
    expect(api.replaced).toEqual([{ pathname: '/products/[id]', params: { id: 'new-milk' } }]);
  });
});
