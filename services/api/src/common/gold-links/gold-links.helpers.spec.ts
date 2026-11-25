import { PgDialect } from 'drizzle-orm/pg-core';
import type { SQL } from 'drizzle-orm';
import { describe, expect, it } from 'vitest';

import { linkListing, mergeGold, splitListing, splitListings, type TSqlRunner } from './gold-links.helpers.js';

const dialect = new PgDialect();

/** answers each execute() with the next queued rows and keeps the SQL */
const fakeDb = (answers: unknown[][]) => {
  const statements: string[] = [];
  const db = {
    execute: async (query: SQL) => {
      statements.push(dialect.sqlToQuery(query).sql.replace(/\s+/g, ' ').trim());
      return answers.shift() ?? [];
    },
  } as unknown as TSqlRunner;
  return { db, statements };
};

describe('splitListing', () => {
  it('refuses the only listing of a gold product', async () => {
    const { db } = fakeDb([[{ gid: 'g1', n: 1 }]]);
    await expect(splitListing(db, 's1')).rejects.toThrow(/only listing/);
  });

  it('moves the listing to a new product, manual, and records the rejected pair', async () => {
    const { db, statements } = fakeDb([[{ gid: 'g1', n: 3 }], [{ id: 'g2' }], [], [{ id: 'c1' }]]);
    await expect(splitListing(db, 's1')).resolves.toEqual({ fromGoldId: 'g1', goldProductId: 'g2' });
    expect(statements[1]).toMatch(/^insert into gold_products/);
    expect(statements[2]).toContain("source = 'manual'");
    expect(statements[3]).toContain("'rejected'");
    expect(statements[4]).toMatch(/^insert into gold_merge_candidate_members/);
    expect(statements[5]).toMatch(/^update gold_products g set brand_id/);
  });
});

describe('linkListing', () => {
  it('refuses moving the only listing of another product (that is a merge)', async () => {
    const { db } = fakeDb([[{ id: 'g2' }], [{ id: 's1' }], [{ gid: 'g1', n: 1 }]]);
    await expect(linkListing(db, 's1', 'g2')).rejects.toThrow(/merge that product/);
  });

  it('refuses a listing already in the product', async () => {
    const { db } = fakeDb([[{ id: 'g2' }], [{ id: 's1' }], [{ gid: 'g2', n: 4 }]]);
    await expect(linkListing(db, 's1', 'g2')).rejects.toThrow(/already/);
  });

  it('moves a listing as manual and recomputes both products', async () => {
    const { db, statements } = fakeDb([[{ id: 'g2' }], [{ id: 's1' }], [{ gid: 'g1', n: 2 }]]);
    await expect(linkListing(db, 's1', 'g2')).resolves.toEqual({ fromGoldId: 'g1' });
    expect(statements[3]).toContain("source = 'manual'");
    expect(statements.filter((s) => s.startsWith('update gold_products g set brand_id'))).toHaveLength(2);
  });

  it('inserts an unlinked listing', async () => {
    const { db, statements } = fakeDb([[{ id: 'g2' }], [{ id: 's1' }], []]);
    await expect(linkListing(db, 's1', 'g2')).resolves.toEqual({ fromGoldId: undefined });
    expect(statements[3]).toMatch(/^insert into silver_products_gold_product/);
  });
});

describe('splitListings', () => {
  const members = [{ silver_product_id: 's1' }, { silver_product_id: 's2' }, { silver_product_id: 's3' }];

  it('refuses splitting off every listing', async () => {
    const { db } = fakeDb([members]);
    await expect(splitListings(db, 'g1', ['s1', 's2', 's3'])).rejects.toThrow(/at least one/);
  });

  it('refuses a listing from another product', async () => {
    const { db } = fakeDb([members]);
    await expect(splitListings(db, 'g1', ['s1', 's9'])).rejects.toThrow(/not in this gold product/);
  });

  it('moves the chosen listings together to one new product, manual, with the rejected pair', async () => {
    const { db, statements } = fakeDb([members, [{ id: 'g2' }], [], [{ id: 'c1' }]]);
    await expect(splitListings(db, 'g1', ['s1', 's2', 's1'])).resolves.toEqual({ goldProductId: 'g2' });
    expect(statements[1]).toMatch(/^insert into gold_products/);
    expect(statements[2]).toContain("source = 'manual'");
    expect(statements[2]).toContain('silver_product_id in ($');
    expect(statements[3]).toContain("'rejected'");
    expect(statements.filter((q) => q.startsWith('update gold_products g set brand_id'))).toHaveLength(2);
  });
});

describe('mergeGold', () => {
  it('moves listings, barcodes, images and user rows to the keeper, then deletes the member', async () => {
    const { db, statements } = fakeDb([[{ '?column?': 1 }], [{ '?column?': 1 }]]);
    await expect(mergeGold(db, 'k', ['k', 'm'])).resolves.toBe(1);
    const joined = statements.join('\n');
    for (const table of ['silver_products_gold_product', 'gold_product_barcodes', 'gold_product_images', 'user_product_stats', 'receipt_lines'])
      expect(joined).toContain(`update ${table} `);
    const deleteAt = statements.findIndex((q) => q.startsWith('delete from gold_products'));
    expect(deleteAt).toBeGreaterThan(statements.findIndex((q) => q.startsWith('update receipt_lines')));
  });

  it('skips a member that is already gone', async () => {
    const { db } = fakeDb([[{ '?column?': 1 }], []]);
    await expect(mergeGold(db, 'k', ['m'])).resolves.toBe(0);
  });
});
