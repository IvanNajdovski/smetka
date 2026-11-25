import { GoldAdminFilterEnum, SilverAdminFilterEnum } from '@smetka/shared-types';
import { PgDialect } from 'drizzle-orm/pg-core';
import { describe, expect, it } from 'vitest';

import { filterCountColumns } from '../../common/search/admin-search.helpers.js';
import { SILVER_FILTER_SQL } from '../silver-admin/silver-admin.constants.js';
import { BLOCKED_IMAGE_HOSTS, GOLD_FILTER_SQL } from './gold-admin.constants.js';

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

  it('flags an image from a blocked host as a copyright conflict', () => {
    const condition = GOLD_FILTER_SQL[GoldAdminFilterEnum.CopyrightConflict];
    expect(condition).toContain('replace_reason is not null');
    for (const host of BLOCKED_IMAGE_HOSTS) expect(condition).toContain(host.replace(/\./g, '\\.'));
  });
});
