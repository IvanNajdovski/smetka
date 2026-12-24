import { act, create } from 'react-test-renderer';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { useBarcodeScan } from './use-barcode-scan.hook';

const lookup = vi.hoisted(() => ({
  asked: [] as string[],
  items: {} as Record<string, { goldProductId: string }[]>,
  hasNextPage: false,
  isPlaceholderData: false,
}));
vi.mock('@/api/queries/landing/landing.queries', () => ({
  useProductsInfiniteQuery: ({ q }: { q: string }, enabled: boolean) => {
    if (enabled) lookup.asked.push(q);
    return {
      data: enabled ? { pages: [{ items: lookup.items[q] ?? [] }] } : undefined,
      hasNextPage: lookup.hasNextPage,
      isPlaceholderData: lookup.isPlaceholderData,
    };
  },
}));

const MILK = '5310001000011';
const COFFEE = '3800020430781';

describe('useBarcodeScan', () => {
  let scan: ReturnType<typeof useBarcodeScan>;
  const Scanner = () => {
    scan = useBarcodeScan();
    return null;
  };

  beforeEach(() => {
    Object.assign(lookup, {
      asked: [],
      items: { [MILK]: [{ goldProductId: 'milk' }], [COFFEE]: [{ goldProductId: 'coffee' }] },
      hasNextPage: false,
      isPlaceholderData: false,
    });
    act(() => void create(<Scanner />));
  });
  const read = (code: string) => act(() => scan.handleScan(code));

  it('looks nothing up before a scan', () => {
    expect(lookup.asked).toEqual([]);
    expect(scan.scanned).toBeUndefined();
  });

  it("opens a code's one product, with what the lookup already has", () => {
    read(MILK);
    expect(scan.scanned).toEqual({ goldProductId: 'milk', listed: { goldProductId: 'milk' } });
  });

  it('ignores what is not a barcode', () => {
    for (const data of ['https://smetka.mk', '123', '123456789']) read(data);
    expect(scan.code).toBe('');
  });

  it('keeps the first code until the user scans again', () => {
    act(() => {
      scan.handleScan(MILK);
      scan.handleScan(COFFEE);
    });
    read(COFFEE);
    expect(scan.code).toBe(MILK);
    act(() => scan.rescan());
    expect(scan.scanned).toBeUndefined();
    read(COFFEE);
    expect(scan.scanned?.goldProductId).toBe('coffee');
  });

  it('leaves none or several products to the list', () => {
    read('12345678');
    expect(scan.scanned).toBeUndefined();
    act(() => scan.rescan());
    lookup.items[MILK] = [{ goldProductId: 'milk' }, { goldProductId: 'other' }];
    read(MILK);
    expect(scan.scanned).toBeUndefined();
    expect(scan.products).toHaveLength(2);
  });

  it("never shows the last code's product for a new one", () => {
    lookup.isPlaceholderData = true;
    read(MILK);
    expect(scan.scanned).toBeUndefined();
    expect(scan.products).toEqual([]);
  });

  it('goes on with the product a merged one went to, until the next scan', () => {
    read(MILK);
    act(() => scan.handleMerged('new-milk'));
    expect(scan.scanned).toEqual({ goldProductId: 'new-milk', listed: undefined });
    act(() => scan.rescan());
    read(COFFEE);
    expect(scan.scanned?.goldProductId).toBe('coffee');
  });
});
