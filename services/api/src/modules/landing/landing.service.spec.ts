import { NotFoundException } from '@nestjs/common';
import { PgDialect } from 'drizzle-orm/pg-core';
import type { SQL } from 'drizzle-orm';
import { describe, expect, it, vi } from 'vitest';

import type { TLandingDeal } from '@smetka/shared-types';

import type { TDrizzleDB } from '../database/drizzle.provider.js';
import { LandingService } from './landing.service.js';

/** raw SQL stand-in: each execute() resolves to the next queued rows and
 *  records the rendered query (the SQL itself is checked on a real database) */
function createFakeDb(results: unknown[][]) {
  const queue = [...results];
  const queries: string[] = [];
  const db = {
    execute: async (query: SQL) => {
      queries.push(new PgDialect().sqlToQuery(query).sql);
      return queue.shift() ?? [];
    },
  };
  return { db: db as unknown as TDrizzleDB, queries };
}

const COMPANY_ID = '11111111-1111-4111-8111-111111111111';

const companyRow = {
  id: COMPANY_ID,
  name: 'Витаминка',
  name_en: 'Vitaminka',
  kind: 'manufacturer',
  country: 'North Macedonia',
  logo_url: null,
  website_url: 'https://vitaminka.com.mk',
  description: null,
  name_sq: null,
  description_mk: null,
  description_sq: null,
};

describe('LandingService.companyPage', () => {
  it('404s for an unknown company', async () => {
    const { db } = createFakeDb([[]]);
    await expect(new LandingService(db).companyPage(COMPANY_ID)).rejects.toBeInstanceOf(NotFoundException);
  });

  it('404s when none of its brands has a released product with an image', async () => {
    const { db } = createFakeDb([[companyRow], []]);
    await expect(new LandingService(db).companyPage(COMPANY_ID)).rejects.toBeInstanceOf(NotFoundException);
  });

  it('groups made and distributed brands, counts products and caches the page', async () => {
    const { db, queries } = createFakeDb([
      [companyRow],
      [
        { id: 'b1', name: 'Бананица', name_en: 'Bananica', logo_url: 'x.webp', made: true, n: 3 },
        { id: 'b2', name: 'Чоко', name_en: null, logo_url: null, made: true, n: 7 },
        { id: 'b3', name: 'Увоз', name_en: null, logo_url: null, made: false, n: 2 },
      ],
      [{ id: 'd1', name: 'Слатки', name_en: 'Sweets', name_sq: null, n: 12 }],
    ]);
    const service = new LandingService(db);
    const page = await service.companyPage(COMPANY_ID);
    expect(page.company).toMatchObject({ name: 'Витаминка', nameEn: 'Vitaminka', kind: 'manufacturer' });
    expect(page.madeBrands.map((b) => b.id)).toEqual(['b2', 'b1']);
    expect(page.distributedBrands).toEqual([{ id: 'b3', name: 'Увоз', nameEn: undefined, logoUrl: undefined, productCount: 2 }]);
    expect(page.productCount).toBe(12);
    expect(page.departments).toEqual([{ id: 'd1', name: 'Слатки', nameEn: 'Sweets', nameSq: undefined, productCount: 12 }]);
    // its brands: made ones and MK-distributed ones, own labels left out
    expect(queries[1]).toContain('brand_distributors');
    expect(queries[1]).toContain("bd.country = 'MK'");
    expect(queries[1]).toContain('private_label_chain_id is null');
    // counts are the products the compare list shows
    expect(queries[1]).toContain('gold_chain_prices');
    expect(queries[2]).toContain('gold_chain_prices');

    await service.companyPage(COMPANY_ID);
    expect(queries).toHaveLength(3);
  });

  it('leaves kind unset for a company not reviewed yet', async () => {
    const { db } = createFakeDb([
      [{ ...companyRow, kind: null }],
      [{ id: 'b1', name: 'Б1', name_en: null, logo_url: null, made: true, n: 1 }],
      [],
    ]);
    expect((await new LandingService(db).companyPage(COMPANY_ID)).company.kind).toBeUndefined();
  });
});

describe('LandingService.companyPage without prices today', () => {
  it('keeps the page and counts 0', async () => {
    const { db } = createFakeDb([[companyRow], [{ id: 'b1', name: 'Б1', name_en: null, logo_url: null, made: true, n: 0 }], []]);
    const page = await new LandingService(db).companyPage(COMPANY_ID);
    expect(page.madeBrands.map((b) => b.id)).toEqual(['b1']);
    expect(page.productCount).toBe(0);
  });
});

describe('LandingService.brandPage', () => {
  it('counts only products priced on the latest day, like the list its chips filter', async () => {
    const { db, queries } = createFakeDb([
      [
        { id: 'c1', name: 'Шминка за очи', name_en: 'Eye makeup', name_sq: null, parent_id: 'd1', n: 104 },
        { id: 'c2', name: 'Шминка за лице', name_en: 'Face makeup', name_sq: null, parent_id: 'd1', n: 76 },
      ],
      [],
      [],
      [{ n: 3 }],
    ]);
    const service = new LandingService(db);
    vi.spyOn(service as unknown as { loadCatalogBrand: () => Promise<unknown> }, 'loadCatalogBrand').mockResolvedValue({
      id: COMPANY_ID,
      name: 'Есенс',
    });
    const page = await service.brandPage(COMPANY_ID);
    expect(page.categories.map((c) => c.productCount)).toEqual([104, 76]);
    expect(page.productCount).toBe(180);
    expect(queries[0]).toContain('gcp.day = (select max(day) from gold_chain_prices)');
    expect(queries[0]).toContain('ch.enabled');
  });
});

describe('LandingService.companyDirectory chips', () => {
  const DEPARTMENT_ID = '22222222-2222-4222-8222-222222222222';
  const departments = [
    { id: 'd1', name: 'Друго', name_en: 'Zzz', name_sq: null, companies: 0 },
    { id: 'd2', name: 'Пијалаци', name_en: 'Beverages', name_sq: null, companies: 3 },
  ];
  const countries = [{ country: 'Germany', companies: 0 }];

  it("counts each row under the other row's pick, not its own, and keeps the chips at 0", async () => {
    // no company matches: the list, then the two chip rows
    const { db, queries } = createFakeDb([[], departments, countries]);
    const page = await new LandingService(db).companyDirectory({ page: 0, pageSize: 30, departmentId: DEPARTMENT_ID, country: 'Germany' });
    expect(page.departments.map((d) => [d.id, d.companyCount])).toEqual([['d2', 3], ['d1', 0]]);
    expect(page.countries).toEqual([{ country: 'Germany', companyCount: 0 }]);
    const [, departmentSql, countrySql] = queries;
    expect(departmentSql).toMatch(/filter \(where true and m\.country = \$1/);
    expect(departmentSql).not.toContain('links.dept_id = $');
    expect(countrySql).toMatch(/filter \(where true and links\.dept_id = \$1/);
    expect(countrySql).not.toContain('m.country = $');
  });

  it('caches the unfiltered chips only', async () => {
    const { db, queries } = createFakeDb([[], departments, countries, [], [], departments, countries]);
    const service = new LandingService(db);
    await service.companyDirectory({ page: 0, pageSize: 30 });
    expect(queries).toHaveLength(3);
    await service.companyDirectory({ page: 0, pageSize: 30 });
    expect(queries).toHaveLength(4);
    await service.companyDirectory({ page: 0, pageSize: 30, q: 'вита' });
    expect(queries).toHaveLength(7);
    expect(queries[5]).toContain('m.name ilike');
    expect(queries[6]).toContain('m.name ilike');
  });
});

describe('LandingService.companyDeals', () => {
  it("pages the home page's deals of the company's brands", async () => {
    const { db } = createFakeDb([]);
    const service = new LandingService(db);
    const deal = (id: string, brandId: string, chainsSelling: number) =>
      ({ goldProductId: id, brand: { id: brandId, name: brandId }, chainsSelling, discountPct: 20 }) as TLandingDeal;
    vi.spyOn(service, 'companyPage').mockResolvedValue({
      company: { id: COMPANY_ID, name: 'X' },
      madeBrands: [{ id: 'b1', name: 'b1', productCount: 1 }],
      distributedBrands: [{ id: 'b2', name: 'b2', productCount: 1 }],
      departments: [],
      productCount: 2,
    });
    const lists = {
      day: '2026-12-03',
      all: [],
      every: [deal('a', 'b1', 2), deal('b', 'other', 9), deal('c', 'b2', 5), deal('d', 'b1', 1)],
      departments: [],
    };
    vi.spyOn(service as unknown as { dealLists: () => Promise<typeof lists> }, 'dealLists').mockResolvedValue(lists);

    const first = await service.companyDeals(COMPANY_ID, { page: 0, pageSize: 2 });
    expect(first.items.map((d) => d.goldProductId)).toEqual(['c', 'a']);
    expect(first.total).toBe(3);
    const second = await service.companyDeals(COMPANY_ID, { page: 1, pageSize: 2 });
    expect(second.items.map((d) => d.goldProductId)).toEqual(['d']);
  });
});

describe('LandingService.products with companyId', () => {
  it("narrows the compare list to the company's brands", async () => {
    const { db, queries } = createFakeDb([[{ day: '2026-12-03' }], []]);
    const page = await new LandingService(db).products({ page: 0, pageSize: 24, companyId: COMPANY_ID });
    expect(page.items).toEqual([]);
    expect(queries[1]).toMatch(/g\.brand_id in \(\s*select b\.id from brands b/);
    expect(queries[1]).toContain('brand_distributors');
  });
});

describe('LandingService.products barcode lookup', () => {
  it.each(['12345678', '123456789012', '0123456789012', '12345678901234'])('uses exact codes for %s', async (q) => {
    const { db, queries } = createFakeDb([[{ day: '2026-12-03' }], []]);
    await new LandingService(db).products({ page: 0, pageSize: 24, q });
    expect(queries[1]).toContain('from gold_product_barcodes where barcode in');
    expect(queries[1]).not.toContain(q);
  });
  it('keeps name searches for ordinary quantities', async () => {
    const { db, queries } = createFakeDb([[{ day: '2026-12-03' }], []]);
    await new LandingService(db).products({ page: 0, pageSize: 24, q: 'milk 1000' });
    expect(queries[1]).not.toContain('from gold_product_barcodes');
  });
});

describe('LandingService search order', () => {
  const run = async (q: string, sort?: 'price') => {
    const { db, queries } = createFakeDb([[{ day: '2026-12-03' }], []]);
    await new LandingService(db).products({ page: 0, pageSize: 24, q, sort } as never);
    return queries[1];
  };
  it('puts the closest spelling of a long word first', async () => {
    const text = await run('mediqube');
    expect(text).toContain('strict_word_similarity');
    expect(text).toMatch(/order by\s+closeness desc, best_cut is null/);
  });
  it('keeps the usual order for short words, barcodes and a price sort', async () => {
    expect(await run('milka')).not.toContain('closeness desc');
    expect(await run('0123456789012')).not.toContain('closeness desc');
    expect(await run('mediqube', 'price')).not.toContain('closeness desc');
  });
});

describe('LandingService.productRows search', () => {
  it('keeps only the matches and is never cached', async () => {
    const { db, queries } = createFakeDb([[{ day: '2026-12-03' }], [], [], [], []]);
    const service = new LandingService(db);
    expect((await service.productRows({ q: 'medicube' })).rows).toEqual([]);
    expect(queries[1]).toContain('strict_word_similarity');
    expect(queries[1]).toContain('partition by row_id order by closeness desc');
    const before = queries.length;
    await service.productRows({ q: 'medicube' });
    expect(queries.length).toBeGreaterThan(before);
  });
});

describe('LandingService.productPage pack prices', () => {
  it('keeps prices per unit and preserves linked and unlinked rows without a price', async () => {
    const { db } = createFakeDb([
      [{ id: 'pack', name: 'Pack', image_url: 'pack.webp', size_value: null }],
      [], // images
      [], // pricing day
      [], // chains' list dates
      [
        { label: 'Milk', quantity: 3, id: 'milk', name: 'Milk', unit_price: 52.5 },
        { label: 'Cocoa', quantity: 1, id: 'cocoa', name: 'Cocoa', unit_price: null },
        { label: 'Toy', quantity: 1, id: null, unit_price: null },
      ],
      [], // containing packs
    ]);
    const page = await new LandingService(db).productPage('pack');
    expect(page.packContents).toMatchObject([
      { quantity: 3, product: { id: 'milk' }, unitPrice: 52.5 },
      { quantity: 1, product: { id: 'cocoa' }, unitPrice: undefined },
      { label: 'Toy', product: undefined, unitPrice: undefined },
    ]);
  });
});

describe('LandingService.productPage list dates', () => {
  it("dates an old list's offer and leaves a recent one alone, price and order unchanged", async () => {
    const { db } = createFakeDb([
      [{ id: 'p', name: 'P', image_url: 'p.webp', size_value: null }],
      [], // images
      [
        { slug: 'kam', read_day: '2026-12-24', stamp: '2026-12-09', stamp_seen: '2026-12-25', today: '2026-12-25' },
        { slug: 'vero', read_day: '2026-12-25', stamp: '2026-12-25', stamp_seen: '2026-12-25', today: '2026-12-25' },
      ],
    ]);
    const service = new LandingService(db);
    const offers = ['kam', 'vero'].map((slug, i) => ({ chain: { id: slug, slug, name: slug }, price: 50 + i }));
    vi.spyOn(service, 'products').mockResolvedValue({ day: '2026-12-24', items: [{ offers }] } as never);
    const page = await service.productPage('p');
    expect(page.offers.map((o) => [o.chain.slug, o.price, o.listDate])).toEqual([
      ['kam', 50, '2026-12-09'],
      ['vero', 51, undefined],
    ]);
  });
});

describe('LandingService.productPage label data', () => {
  it('neither reads nor sends diet facts, ingredients or nutrition while the feature is off', async () => {
    const { db, queries } = createFakeDb([[{ id: 'p', name: 'P', image_url: 'p.webp', size_value: null }]]);
    const page = await new LandingService(db).productPage('p');
    expect(queries.join()).not.toMatch(/gold_product_dietary|product_label_data|product_data/);
    const sent = JSON.parse(JSON.stringify(page)) as Record<string, unknown>;
    for (const key of ['dietary', 'ingredients', 'nutrition', 'dataCredit']) expect(sent).not.toHaveProperty(key);
  });
});

describe('LandingService.products pack indicators', () => {
  it('counts repeated and unlinked items independently of the number of brands', async () => {
    const { db } = createFakeDb([
      [{ day: '2026-12-15' }],
      ['pack', 'unlinked', 'single'].map((gid) => ({ gid, name: gid, offers: [], m: null, n: 0, total: 3 })),
      [], // images
      [], // own brands
      [
        { gid: 'pack', quantity: 3, id: 'brand', name: 'Brand' },
        { gid: 'pack', quantity: 1, id: 'brand', name: 'Brand' },
        { gid: 'pack', quantity: 1, id: null, name: null },
        { gid: 'unlinked', quantity: 2, id: null, name: null },
      ],
    ]);
    const { items } = await new LandingService(db).products({ page: 0, pageSize: 3 });
    expect(items[0]).toMatchObject({ packItemCount: 5, brands: [{ id: 'brand' }] });
    expect(items[1].packItemCount).toBe(2);
    expect(items[1].brands).toBeUndefined();
    expect(items[2].packItemCount).toBeUndefined();
  });
});
