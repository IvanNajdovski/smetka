import { GoldAdminFilterEnum, SilverAdminFilterEnum } from '@smetka/shared-types';
import { PgDialect } from 'drizzle-orm/pg-core';
import { describe, expect, it } from 'vitest';

import { filterCountColumns } from '../../common/search/admin-search.helpers.js';
import { SILVER_FILTER_SQL } from '../silver-admin/silver-admin.constants.js';
import { BLOCKED_IMAGE_HOSTS, GOLD_FILTER_SQL, GOLD_IMAGE_FLAGS_JOIN, GOLD_WARNINGS_JOIN, IMAGE_CONFLICT_SQL, OPEN_WARNING_SQL } from './gold-admin.constants.js';

const dialect = new PgDialect();

describe('admin quick filters', () => {
  it('has a condition for every gold and silver filter', () => {
    for (const key of Object.values(GoldAdminFilterEnum)) expect(GOLD_FILTER_SQL[key]).toBeTruthy();
    for (const key of Object.values(SilverAdminFilterEnum)) expect(SILVER_FILTER_SQL[key]).toBeTruthy();
  });

  it('counts the total and each filter under its own key', () => {
    const q = dialect.sqlToQuery(filterCountColumns(SILVER_FILTER_SQL)).sql;
    expect(q.startsWith('count(*)::int as total')).toBe(true);
    expect(q).toContain(`count(*) filter (where s.size_value is null)::int as "noSize"`);
  });

  it('tags both products of a pair, and neither once one is merged away', () => {
    expect(GOLD_FILTER_SQL[GoldAdminFilterEnum.HasWarning]).toBe('w.newest is not null');
    expect(GOLD_WARNINGS_JOIN).toContain('values (f.gold_product_id), (f.other_gold_product_id)');
    expect(GOLD_WARNINGS_JOIN).toContain(OPEN_WARNING_SQL);
    expect(OPEN_WARNING_SQL).toContain('f.gold_product_id is not null and f.other_gold_product_id is not null');
  });

  it('flags an image from a blocked host as a copyright conflict', () => {
    expect(GOLD_FILTER_SQL[GoldAdminFilterEnum.CopyrightConflict]).toBe('im.conflict');
    expect(GOLD_IMAGE_FLAGS_JOIN).toContain(IMAGE_CONFLICT_SQL);
    expect(IMAGE_CONFLICT_SQL).toContain('replace_reason is not null');
    for (const host of BLOCKED_IMAGE_HOSTS) expect(IMAGE_CONFLICT_SQL).toContain(host.replace(/\./g, '\\.'));
  });
});
