import { describe, expect, it } from 'vitest';
import { LandingHighlightKindEnum } from '@smetka/shared-types';
import type { ILandingProduct } from '@smetka/shared-types';

import {
  withAvailability,
  withPriceRange,
  heroSlideOrder,
  storeCities,
  toChainStore,
  attachBrands,
  attachImages,
  compareProduct,
  dealChainFirst,
  interleaveDeals,
  posnoOf,
  sizeLabelOf,
  pickHighlights,
  productsFor,
  productsKey,
  checkedRegular,
  withDiscountCheck,
  toOffer,
  matchesSearch,
  newProductLists,
  dealsOfBrands,
  companyBrandGroups,
  priceLevels,
  priceMovesByChain,
} from './landing.helpers.js';
import type { IDepartmentProducts, IDepartmentStatRow, IPriceMoveRow } from './landing.helpers.js';

const row = (chainId: string, dept: string, o: Partial<IDepartmentStatRow>): IDepartmentStatRow => ({
  chainId,
  departmentId: dept,
  departmentName: dept,
  departmentNameEn: dept,
  products: 100,
  promos: 0,
  productsCompared: 50,
  priceIndex: null,
  ...o,
});

const product = (id: string, o: Partial<ILandingProduct> = {}): ILandingProduct => ({
  goldProductId: id,
  name: id,
  imageUrls: [],
  price: 90,
  ...o,
});

/** one saver per chain/department, and a 20%-off promo unless `noPromos` */
const examples = (rows: IDepartmentStatRow[], noPromos = false) =>
  new Map<string, IDepartmentProducts>(
    rows.map((r) => [
      productsKey(r.chainId, r.departmentId),
      {
        savers: [product(`saver-${r.chainId}-${r.departmentId}`, { marketPrice: 100 })],
        promos: noPromos ? [] : [product(`promo-${r.chainId}-${r.departmentId}`, { regularPrice: 112, discountPct: 20 })],
      },
    ]),
  );

const pick = (rows: IDepartmentStatRow[], noPromos = false) => pickHighlights(rows, examples(rows, noPromos));

describe('pickHighlights', () => {
  it('names the lowest index cheapest and prefers it over choice', () => {
    const picked = pick([
      row('kam', 'Meat', { priceIndex: 0.94, products: 160 }),
      row('vero', 'Meat', { priceIndex: 1.05, products: 940 }),
      row('spar', 'Meat', { priceIndex: 0.99, products: 870, promos: 150 }),
    ]);
    expect(picked.get('kam')?.[0]).toMatchObject({ kind: LandingHighlightKindEnum.Cheapest, value: 0.94, chainsRanked: 3 });
    expect(picked.get('spar')?.[0].kind).toBe(LandingHighlightKindEnum.MostPromos);
    expect(picked.get('vero')?.[0].kind).toBe(LandingHighlightKindEnum.MostChoice);
  });

  it('backs a price claim with savers and a promotion claim with promotions', () => {
    const picked = pick([
      row('kam', 'Meat', { priceIndex: 0.9 }),
      row('vero', 'Meat', { priceIndex: 1.1, promos: 40 }),
      row('spar', 'Meat', { priceIndex: 1.0 }),
    ]);
    expect(picked.get('kam')?.[0].products[0].goldProductId).toBe('saver-kam-Meat');
    expect(picked.get('vero')?.[0].products[0].goldProductId).toBe('promo-vero-Meat');
  });

  it('keeps one row per department, at most two, filling with top discounts', () => {
    const depts = ['Fruit & Vegetables', 'Meat', 'Dairy Products', 'Beverages'];
    const rows = depts.flatMap((d) => [row('kam', d, { priceIndex: 0.9 }), row('vero', d, { priceIndex: 1.1, products: 500 })]);
    const picked = pick(rows);
    expect(picked.get('kam')!.map((h) => h.departmentNameEn)).toEqual(['Fruit & Vegetables', 'Meat']);
    // vero wins choice everywhere: three most-choice rows, no filler needed
    expect(picked.get('vero')!.every((h) => h.kind === LandingHighlightKindEnum.MostChoice)).toBe(true);
  });

  it('fills a chain that wins nothing with its deepest promotions', () => {
    const rows = [
      row('kam', 'Meat', { priceIndex: 0.9, products: 300 }),
      row('ram', 'Meat', { priceIndex: 1.1 }),
      row('spar', 'Meat', { priceIndex: 1.0 }),
    ];
    const ram = pick(rows).get('ram')!;
    expect(ram).toHaveLength(1);
    expect(ram[0]).toMatchObject({ kind: LandingHighlightKindEnum.TopDiscount, value: 20 });
  });

  it('skips a highlight with nothing to show beside it', () => {
    const rows = [row('kam', 'Meat', { priceIndex: 0.9 }), row('vero', 'Meat', { priceIndex: 1.1, products: 500 })];
    const picked = pickHighlights(rows, new Map());
    expect(picked.get('kam')).toEqual([]);
  });

  it('ignores departments outside the list and lone chains', () => {
    const picked = pick([
      row('kam', 'Toys', { priceIndex: 0.5 }),
      row('vero', 'Toys', { priceIndex: 1.2 }),
      row('kam', 'Meat', { priceIndex: 0.5 }),
    ], true);
    expect([...picked.values()].flat()).toEqual([]);
  });

  it('never calls an above-market or two-chain lowest index cheapest', () => {
    const above = pick([
      row('a', 'Meat', { priceIndex: 1.001 }),
      row('b', 'Meat', { priceIndex: 1.02 }),
      row('c', 'Meat', { priceIndex: 1.03 }),
    ]);
    expect(above.get('a')?.some((h) => h.kind === LandingHighlightKindEnum.Cheapest)).toBe(false);
    const two = pick([row('a', 'Meat', { priceIndex: 0.9 }), row('b', 'Meat', { priceIndex: 1.1 })]);
    expect(two.get('a')?.[0].kind).toBe(LandingHighlightKindEnum.BelowMarket);
  });

  it('makes no promotions claim under the minimum', () => {
    const picked = pick([row('a', 'Meat', { promos: 4 }), row('b', 'Meat', { promos: 2, products: 50 })], true);
    expect(picked.get('a')?.map((h) => h.kind)).toEqual([LandingHighlightKindEnum.MostChoice]);
  });
});

describe('pickHighlights counting facts', () => {
  const ranked = new Set(['vero', 'kam']);
  const found = (o: Partial<IDepartmentProducts>): IDepartmentProducts => ({ promos: [], savers: [], ...o });

  it('gives a chain outside the hero cheapest_on, only_here and range, bigger counts first', () => {
    const rows = [
      row('vero', 'Meat', { products: 900 }),
      row('kam', 'Meat', { products: 160 }),
      row('amaro', 'Alcoholic Beverages', { products: 624 }),
      row('amaro', 'Tobacco Products', { products: 237 }),
      row('amaro', 'Meat', { products: 12 }),
    ];
    const products = new Map([
      [productsKey('amaro', 'Alcoholic Beverages'), found({ popular: [product('a')], onlyHere: [product('u')], onlyHereCount: 3 })],
      [productsKey('amaro', 'Tobacco Products'), found({ popular: [product('t')], cheapest: [product('c')], cheapestCount: 8 })],
      [productsKey('amaro', 'Meat'), found({ popular: [product('m')] })],
    ]);
    const picked = pickHighlights(rows, products, ranked).get('amaro')!;
    expect(picked.map((h) => [h.kind, h.departmentNameEn, h.value])).toEqual([
      [LandingHighlightKindEnum.CheapestOn, 'Tobacco Products', 8],
      [LandingHighlightKindEnum.Range, 'Alcoholic Beverages', 624],
    ]);
    expect(picked[0].products.map((p) => p.goldProductId)).toEqual(['c']);
  });

  it('never gives the counting facts to the hero chains', () => {
    const rows = [row('vero', 'Meat', { products: 900 }), row('kam', 'Meat', { products: 160 })];
    const products = new Map([[productsKey('kam', 'Meat'), found({ popular: [product('m')], onlyHere: [product('u')], onlyHereCount: 40 })]]);
    const kinds = (pickHighlights(rows, products, ranked).get('kam') ?? []).map((h) => h.kind);
    expect(kinds).not.toContain(LandingHighlightKindEnum.OnlyHere);
    expect(kinds).not.toContain(LandingHighlightKindEnum.Range);
  });
});

describe('pickHighlights products', () => {
  it('tops a price claim up with promotions, without duplicates', () => {
    const rows = [row('kam', 'Meat', { priceIndex: 0.9 }), row('vero', 'Meat', { priceIndex: 1.1, products: 500 })];
    const found = new Map<string, IDepartmentProducts>([
      [productsKey('kam', 'Meat'), { savers: [product('a'), product('b')], promos: [product('b'), product('c')] }],
    ]);
    expect(pickHighlights(rows, found).get('kam')![0].products.map((p) => p.goldProductId)).toEqual(['a', 'b', 'c']);
  });

  it('keeps a promotions claim to promotions', () => {
    const rows = [row('kam', 'Meat', { promos: 40 }), row('vero', 'Meat', { promos: 1, products: 500 })];
    const found = new Map<string, IDepartmentProducts>([
      [productsKey('kam', 'Meat'), { savers: [product('a')], promos: [product('c', { discountPct: 20 })] }],
    ]);
    expect(pickHighlights(rows, found).get('kam')![0].products.map((p) => p.goldProductId)).toEqual(['c']);
  });
});

describe('pickHighlights ranked chains', () => {
  it('ranks only the big chains; a small one still gets below market and top discount', () => {
    const rows = [
      row('kam', 'Meat', { priceIndex: 0.95, products: 300 }),
      row('vero', 'Meat', { priceIndex: 1.05, products: 900 }),
      row('spar', 'Meat', { priceIndex: 1.0, products: 800 }),
      row('dim', 'Meat', { priceIndex: 0.9, products: 50 }),
      row('dim', 'Dairy Products', { priceIndex: null, products: 20 }),
    ];
    const picked = pickHighlights(rows, examples(rows), new Set(['kam', 'vero', 'spar']));
    expect(picked.get('kam')?.[0]).toMatchObject({ kind: LandingHighlightKindEnum.Cheapest, chainsRanked: 3 });
    expect(picked.get('dim')!.map((h) => h.kind)).toEqual([
      LandingHighlightKindEnum.BelowMarket,
      LandingHighlightKindEnum.TopDiscount,
    ]);
  });
});

describe('interleaveDeals', () => {
  it('takes one from each list in turn up to the limit', () => {
    expect(interleaveDeals([['a1', 'a2', 'a3'], ['b1'], ['c1', 'c2']], 5)).toEqual(['a1', 'b1', 'c1', 'a2', 'c2']);
    expect(interleaveDeals([[], []], 3)).toEqual([]);
  });
});

describe('productsFor', () => {
  it('lists promotions only for a promotions claim, up to the limit', () => {
    const found = { promos: [product('p1'), product('p2'), product('p3')], savers: [product('s1')] };
    expect(productsFor(LandingHighlightKindEnum.MostPromos, found, 2).map((p) => p.goldProductId)).toEqual(['p1', 'p2']);
    expect(productsFor(LandingHighlightKindEnum.Cheapest, found).map((p) => p.goldProductId)).toEqual(['s1', 'p1', 'p2', 'p3']);
  });
});

describe('attachImages', () => {
  it('uses the gold images in order, else the main image', () => {
    const [a, b, c] = attachImages(
      [product('a', { imageUrl: 'a0' }), product('b', { imageUrl: 'b0' }), product('c')],
      new Map([['a', ['a0', 'a1']]]),
    );
    expect(a.imageUrls).toEqual(['a0', 'a1']);
    expect(b.imageUrls).toEqual(['b0']);
    expect(c.imageUrls).toEqual([]);
  });
});

describe('dealChainFirst', () => {
  const chain = (id: string) => ({ id, slug: id, name: id });
  const deal = { ...product('g', { price: 50, regularPrice: 60, discountPct: 17 }), chain: chain('vero'), chainsSelling: 4, offers: [] };
  it('moves the deal chain ahead of a tie, or puts it in when missing', () => {
    const tied = [{ chain: chain('kam'), price: 50 }, { chain: chain('vero'), price: 50 }, { chain: chain('spar'), price: 55 }];
    expect(dealChainFirst(deal, tied).map((o) => o.chain.id)).toEqual(['vero', 'kam', 'spar']);
    const missing = [{ chain: chain('kam'), price: 50 }, { chain: chain('spar'), price: 50 }, { chain: chain('dim'), price: 50 }];
    expect(dealChainFirst(deal, missing).map((o) => o.chain.id)).toEqual(['vero', 'kam', 'spar']);
  });
});

describe('compareProduct', () => {
  const chains = new Map(
    ['kam', 'vero'].map((id) => [id, { id, slug: id, name: id.toUpperCase() }] as const),
  );
  const row = {
    gid: 'g1',
    name: 'Млеко',
    name_en: null,
    image_url: '/a.webp',
    n: 3,
    m: 60,
    offers: [
      { chain_id: 'kam', price: 50, regular: null },
      { chain_id: 'vero', price: 56, regular: 70 },
      { chain_id: 'gone', price: 58, regular: null },
    ],
  };

  it('prices every known chain, the cheapest on top', () => {
    const p = compareProduct(row, chains);
    expect(p.offers.map((o) => o.chain.id)).toEqual(['kam', 'vero']);
    expect(p).toMatchObject({ price: 50, chain: { id: 'kam' }, marketPrice: 60, chainsSelling: 3 });
    expect(p.discountPct).toBeUndefined();
    expect(p.offers[1]).toMatchObject({ regularPrice: 70, discountPct: 20 });
  });

  it("puts one chain's own price on top for a chain's list", () => {
    expect(compareProduct(row, chains, 'vero')).toMatchObject({ price: 56, regularPrice: 70, discountPct: 20, chain: { id: 'vero' } });
  });

  it('marks an unconfirmed price, which the query sends last', () => {
    const p = compareProduct(
      { ...row, offers: [{ chain_id: 'kam', price: 105, regular: null }, { chain_id: 'vero', price: 73, regular: null, stores: 4, stores_30d: 10 }] },
      chains,
    );
    expect(p).toMatchObject({ price: 105, chain: { id: 'kam' } });
    expect(p.offers[0].unconfirmed).toBeUndefined();
    expect(p.offers[1].unconfirmed).toEqual({ stores: 4, stores30d: 10 });
  });

  it("labels a chain's second-class row, which sits beside its regular price", () => {
    const p = compareProduct(
      {
        ...row,
        offers: [
          { chain_id: 'kam', price: 120, regular: null, second_class: false },
          { chain_id: 'kam', price: 70, regular: null, second_class: true },
        ],
      },
      chains,
    );
    expect(p).toMatchObject({ price: 120, chain: { id: 'kam' } });
    expect(p.offers.map((o) => o.secondClass)).toEqual([undefined, true]);
  });

  it("labels a chain's short-dated row, with the best-before month when known", () => {
    const p = compareProduct(
      {
        ...row,
        offers: [
          { chain_id: 'kam', price: 120, regular: null, short_dated: false, best_before: null },
          { chain_id: 'kam', price: 60, regular: null, short_dated: true, best_before: '2027-03-01' },
          { chain_id: 'kam', price: 70, regular: null, short_dated: true, best_before: null },
        ],
      },
      chains,
    );
    expect(p).toMatchObject({ price: 120, chain: { id: 'kam' } });
    expect(p.offers.map((o) => o.shortDated)).toEqual([undefined, { until: '2027-03' }, {}]);
  });

  it("labels a chain's reduced row and keeps the chain's own price", () => {
    const p = compareProduct(
      {
        ...row,
        offers: [
          { chain_id: 'kam', price: 120, regular: null, reduced: false },
          { chain_id: 'kam', price: 60, regular: null, reduced: true },
        ],
      },
      chains,
    );
    expect(p).toMatchObject({ price: 120, chain: { id: 'kam' } });
    expect(p.offers.map((o) => o.reduced)).toEqual([undefined, true]);
  });
});

describe('toOffer', () => {
  it('is a promotion only when the regular price is above the price', () => {
    const chain = { id: 'kam', slug: 'kam', name: 'KAM' };
    expect(toOffer(chain, 50, 50).discountPct).toBeUndefined();
    expect(toOffer(chain, 75, 100)).toMatchObject({ regularPrice: 100, discountPct: 25 });
  });
});

// prices from 29 December 2026
describe('withDiscountCheck', () => {
  const chain = { id: 'ramstore', slug: 'ramstore', name: 'Ramstore' };
  it('keeps what the shop named and what it charged before, no promotion when that is no more', () => {
    const offer = withDiscountCheck(toOffer(chain, 59, null), { claimed: 67, usual: 57, usual_until: '2026-12-02' });
    expect(offer.regularPrice).toBeUndefined();
    expect(offer.discountPct).toBeUndefined();
    expect(offer.discountCheck).toEqual({ claimedPrice: 67, claimedPct: 12, usualPrice: 57, usualUntil: '2026-12-02' });
  });
  it('a smaller discount: the real one on the offer, the named one beside it', () => {
    const offer = withDiscountCheck(toOffer(chain, 259, 295), { claimed: 399, usual: 295, usual_until: '2026-12-10' });
    expect(offer).toMatchObject({ regularPrice: 295, discountPct: 12, discountCheck: { claimedPct: 35, claimedPrice: 399 } });
  });
  it('leaves every other offer alone', () => {
    expect(withDiscountCheck(toOffer(chain, 75, 100), { claimed: null, usual: null, usual_until: null }).discountCheck).toBeUndefined();
  });
});

describe('checkedRegular', () => {
  it.each([
    [59, 67, null, 67],
    [259, 399, 295, 295],
    [59, 67, 57, undefined],
    [59, null, null, undefined],
    [59, 59, null, undefined],
  ])('price %s, named %s, usual %s: %s', (price, regular, usual, expected) => {
    expect(checkedRegular(price, regular, usual)).toBe(expected);
  });
});

describe('withAvailability', () => {
  const chain = { id: 'kam', slug: 'kam', name: 'KAM' };
  it('sets the store counts for a chain with per-store lists', () => {
    expect(withAvailability(toOffer(chain, 50), 23, 40).availability).toEqual({ stores: 23, of: 40 });
  });
  it('leaves out a national list, a row without counts, and caps at the total', () => {
    expect(withAvailability(toOffer(chain, 50), 1, 1).availability).toBeUndefined();
    expect(withAvailability(toOffer(chain, 50), null, 40).availability).toBeUndefined();
    expect(withAvailability(toOffer(chain, 50), 30, null).availability).toBeUndefined();
    expect(withAvailability(toOffer(chain, 50), 42, 40).availability).toEqual({ stores: 40, of: 40 });
  });
});

describe('attachBrands', () => {
  it('sets the brand where there is one', () => {
    const products = [
      { goldProductId: 'a', name: 'a', imageUrls: [], price: 1 },
      { goldProductId: 'b', name: 'b', imageUrls: [], price: 1 },
    ];
    attachBrands(products, { own: new Map([['a', { id: 'br', name: 'Бимилк', nameEn: 'Bimilk' }]]) });
    expect(products[0]).toMatchObject({ brand: { nameEn: 'Bimilk' } });
    expect(products[1]).not.toHaveProperty('brand');
  });

  it('names the subcategory only where there is no brand', () => {
    const products: ILandingProduct[] = [
      { goldProductId: 'a', name: 'a', imageUrls: [], price: 1 },
      { goldProductId: 'b', name: 'Ананас Свеж', imageUrls: [], price: 1 },
    ];
    const category = { id: 'c', name: 'Свежо овошје', department: { id: 'd', name: 'Овошје и зеленчук' } };
    attachBrands(products, {
      own: new Map([['a', { id: 'br', name: 'Бимилк' }]]),
      categories: new Map([['a', category], ['b', category]]),
    });
    expect(products[0]).not.toHaveProperty('category');
    expect(products[1].category).toEqual(category);
    expect(products[1]).not.toHaveProperty('brand');
  });
});

describe('posnoOf', () => {
  it('is strict without meat, fish, dairy, egg or oil', () => {
    const none = { containsMeat: false, containsFish: false, containsDairy: false, containsEgg: false, containsOil: false };
    expect(posnoOf(none)).toBe('strict');
    expect(posnoOf({ ...none, containsOil: true })).toBe('fish_oil');
    expect(posnoOf({ ...none, containsFish: null })).toBe('fish_oil');
  });

  it('is no with meat, dairy or egg, and unknown while one of them is', () => {
    expect(posnoOf({ containsMeat: false, containsDairy: true, containsEgg: null })).toBe('no');
    expect(posnoOf({ containsMeat: false, containsDairy: false, containsEgg: null })).toBeNull();
    expect(posnoOf({})).toBeNull();
  });
});

describe('sizeLabelOf', () => {
  it('scales grams and millilitres and shows multipacks per item', () => {
    expect(sizeLabelOf(500, 'g', 1)).toBe('500 g');
    expect(sizeLabelOf(1500, 'ml', 1)).toBe('1.5 l');
    expect(sizeLabelOf(100, 'g', 4)).toBe('4 × 100 g');
    expect(sizeLabelOf(10, 'count', 1)).toBe('10 pcs');
  });

  it('has no label without a size', () => {
    expect(sizeLabelOf(null, 'g', 1)).toBeUndefined();
    expect(sizeLabelOf(0, 'g', 1)).toBeUndefined();
  });
});

describe('toChainStore', () => {
  const row = { id: 's1', name: 'КАРПОШ 2', address: 'КАРПОШ 2', town: null, lat: null, lng: null, geocode_confidence: null };

  it('drops a label repeated as address and town', () => {
    expect(toChainStore(row)).toEqual({ id: 's1', name: 'КАРПОШ 2', address: undefined, city: undefined, lat: undefined, lng: undefined, approximate: false });
  });

  it('marks a neighbourhood or town point approximate, a street or seeded point exact', () => {
    expect(toChainStore({ ...row, lat: '41.99', lng: '21.40', geocode_confidence: '0.60' }).approximate).toBe(true);
    expect(toChainStore({ ...row, lat: '41.99', lng: '21.40', geocode_confidence: '0.90' }).approximate).toBe(false);
    expect(toChainStore({ ...row, lat: '41.99', lng: '21.40' })).toMatchObject({ lat: 41.99, lng: 21.4, approximate: false });
  });

  it('keeps a real address and town', () => {
    expect(toChainStore({ ...row, name: 'ВЕРО 3', address: 'Ул. Видое Смилевски Бато бр.7', town: 'Тетово' })).toMatchObject({
      address: 'Ул. Видое Смилевски Бато бр.7',
      city: 'Тетово',
    });
  });
});

describe('storeCities', () => {
  it('counts towns, most stores first, skipping stores without one', () => {
    const s = (city?: string) => ({ id: 'x', name: 'x', city, approximate: false });
    expect(storeCities([s('Тетово'), s('Битола'), s('Тетово'), s()])).toEqual([
      { city: 'Тетово', count: 2 },
      { city: 'Битола', count: 1 },
    ]);
  });
});

describe('matchesSearch', () => {
  it.each([
    ['млеко', ['Млеко Свежо 1л', undefined], true],
    ['mleko', ['Млеко Свежо 1л', undefined], true],
    ['milk', ['Млеко Свежо 1л', 'Fresh Milk 1L'], true],
    ['млеко свежо', ['Свежо Млеко 1л', undefined], true],
    ['млеко јогурт', ['Млеко Свежо 1л', undefined], false],
    ['кафе', ['Чај Камилица', 'Chamomile Tea'], false],
  ] as const)('%s in %j → %s', (q, names, expected) => {
    expect(matchesSearch(q, [...names])).toBe(expected);
  });
});

describe('heroSlideOrder', () => {
  const slide = (id: string, heroPosition?: number) => ({ id, chain: { heroPosition } });
  const slides = [slide('a'), slide('b', 2), slide('c'), slide('d', 1), slide('e')];

  it('puts paid places first in place order', () => {
    expect(heroSlideOrder(slides).slice(0, 2).map((s) => s.id)).toEqual(['d', 'b']);
  });

  it('shuffles the unpaid chains and keeps every one', () => {
    const order = heroSlideOrder(slides, () => 0).map((s) => s.id);
    expect(order.slice(2).sort()).toEqual(['a', 'c', 'e']);
    expect(order.slice(2)).not.toEqual(['a', 'c', 'e']);
  });

  it('leaves the input alone', () => {
    heroSlideOrder(slides);
    expect(slides.map((s) => s.id)).toEqual(['a', 'b', 'c', 'd', 'e']);
  });
});

describe('withPriceRange', () => {
  const chain = { id: 'spar', slug: 'spar', name: 'Spar' };
  it.each([
    [100, 104, 1],
    [100, 110, 2],
    [100, 115, 3],
    [69.4, 79.2, 2],
  ])('%s–%s ден is %s bar(s)', (lo, hi, level) => {
    expect(withPriceRange(toOffer(chain, lo), lo, hi).priceRange).toEqual({ low: Math.round(lo), high: Math.round(hi), level });
  });
  it.each([
    [70, 70],
    [69.6, 70.4],
    [null, 80],
    [undefined, undefined],
  ])('leaves it out for %s–%s (one price, rounded the same, or no data)', (lo, hi) => {
    expect(withPriceRange(toOffer(chain, 70), lo, hi).priceRange).toBeUndefined();
  });
});

describe('compareProduct grade', () => {
  const chains = new Map([['vero', { id: 'vero', slug: 'vero', name: 'Vero' }]]);
  const row = (grade: number | null) => ({
    gid: 'g',
    name: 'Банани',
    name_en: null,
    image_url: 'x',
    n: 1,
    m: null,
    offers: [{ chain_id: 'vero', price: 69, regular: null, grade }],
  });
  it('carries a known grade and drops anything else', () => {
    expect(compareProduct(row(0), chains).offers[0].grade).toBe(0);
    expect(compareProduct(row(2), chains).offers[0].grade).toBe(2);
    expect(compareProduct(row(null), chains).offers[0].grade).toBeUndefined();
    expect(compareProduct(row(7), chains).offers[0].grade).toBeUndefined();
  });
});

describe('newProductLists', () => {
  it("keeps a chain's trusted rows and lists a product new to the market once, from its first chain", () => {
    const lists = newProductLists([
      { chain_id: 'vero', gid: 'a', ok: true, market: true },
      { chain_id: 'spar', gid: 'a', ok: true, market: false },
      // a chain's first weeks: not new there, and not new to the market
      { chain_id: 'tinex', gid: 'b', ok: false, market: false },
      { chain_id: 'spar', gid: 'c', ok: true, market: false },
    ]);
    expect(lists.market).toEqual(['a']);
    expect(lists.byChain.get('vero')).toEqual(['a']);
    expect(lists.byChain.get('spar')).toEqual(['a', 'c']);
    expect(lists.byChain.has('tinex')).toBe(false);
  });
});

describe('dealsOfBrands', () => {
  const deal = (id: string, brandId: string | undefined, chainsSelling: number, discountPct: number) =>
    ({
      goldProductId: id,
      name: id,
      imageUrl: '',
      imageUrls: [],
      price: 1,
      discountPct,
      chainsSelling,
      offers: [],
      brand: brandId ? { id: brandId, name: brandId } : undefined,
    }) as unknown as Parameters<typeof dealsOfBrands>[0][number];

  it("keeps the company's brands, widely sold first, then the deeper cut", () => {
    const deals = [
      deal('a', 'b1', 3, 20),
      deal('b', 'other', 9, 50),
      deal('c', 'b2', 5, 10),
      deal('d', undefined, 9, 50),
      deal('e', 'b1', 3, 40),
    ];
    expect(dealsOfBrands(deals, ['b1', 'b2']).map((d) => d.goldProductId)).toEqual(['c', 'e', 'a']);
  });

  it('is empty without brands', () => {
    expect(dealsOfBrands([deal('a', 'b1', 3, 20)], [])).toEqual([]);
  });
});

describe('companyBrandGroups', () => {
  const brand = (id: string, productCount: number, name = id) => ({ id, name, productCount });

  it('sorts each group by products, a brand with nothing priced last, and drops repeats', () => {
    const { madeBrands, distributedBrands } = companyBrandGroups(
      [brand('m1', 2), brand('m2', 0), brand('m3', 9)],
      [brand('d1', 4), brand('m1', 2), brand('d2', 4, 'a-first'), brand('d1', 4)],
    );
    expect(madeBrands.map((b) => b.id)).toEqual(['m3', 'm1', 'm2']);
    // m1 is made by the company, so only under "makes"
    expect(distributedBrands.map((b) => b.id)).toEqual(['d2', 'd1']);
  });
});

describe('priceLevels', () => {
  const row = (chainId: string, dept: string, compared: number, priceIndex: number | null): IDepartmentStatRow => ({
    chainId,
    departmentId: dept,
    departmentName: dept,
    departmentNameEn: dept,
    products: compared,
    promos: 0,
    productsCompared: compared,
    priceIndex,
  });

  it('weights the index by products compared and lists departments biggest first', () => {
    const levels = priceLevels([row('a', 'drinks', 100, 1.1), row('a', 'dairy', 300, 0.9), row('a', 'meat', 50, null)], 100);
    expect(levels.get('a')?.index).toBe(0.95);
    expect(levels.get('a')?.productsCompared).toBe(400);
    expect(levels.get('a')?.departments.map((d) => d.id)).toEqual(['dairy', 'drinks']);
  });

  it('leaves out a chain with too few products compared', () => {
    expect(priceLevels([row('b', 'dairy', 40, 0.8)], 100).has('b')).toBe(false);
  });
});

describe('priceMovesByChain', () => {
  const row = (chainId: string, dept: string, compared: number, down: number, up: number): IPriceMoveRow => ({
    chainId,
    since: '2026-12-02',
    day: '2026-12-09',
    departmentId: dept,
    name: dept,
    nameEn: dept,
    compared,
    down,
    up,
  });

  it('sums the departments and names the one that changed most', () => {
    const m = priceMovesByChain([row('a', 'dairy', 100, 5, 1), row('a', 'drinks', 100, 2, 9)], 100).get('a');
    expect(m).toMatchObject({ compared: 200, down: 7, up: 10, since: '2026-12-02', day: '2026-12-09' });
    expect(m?.topDepartment?.id).toBe('drinks');
  });

  it('has no top department when nothing moved, and drops small chains', () => {
    const moves = priceMovesByChain([row('a', 'dairy', 150, 0, 0), row('b', 'dairy', 20, 3, 0)], 100);
    expect(moves.get('a')?.topDepartment).toBeUndefined();
    expect(moves.has('b')).toBe(false);
  });
});
