import { sql } from 'drizzle-orm';
import { PgDialect } from 'drizzle-orm/pg-core';
import { describe, expect, it } from 'vitest';

import { escapeLike, nameSearch, pageBounds, parseFilterKeys } from './admin-search.helpers.js';
import { searchVariants } from './mk-translit.helpers.js';

const dialect = new PgDialect();
const render = (term: string, exact = false) => {
  const where = nameSearch(
    term,
    [(p) => sql`name ilike ${p}`, (p) => sql`name_en ilike ${p}`],
    exact ? [(c) => sql`barcode = ${c}`] : [],
  );
  return where ? dialect.sqlToQuery(where) : undefined;
};

describe('nameSearch', () => {
  it('is undefined for an empty term', () => {
    expect(render('   ')).toBeUndefined();
  });

  it('searches every name column in both scripts', () => {
    const q = render('Milka')!;
    expect(q.params).toEqual(['%milka%', '%milka%', '%милка%', '%милка%']);
    expect(q.sql).toBe('((name ilike $1 or name_en ilike $2 or name ilike $3 or name_en ilike $4))');
  });

  it('needs every word, each in any column', () => {
    const q = render('мерси вино')!;
    expect(q.sql.split(' and ').length).toBe(2);
    expect(q.params).toContain('%mersi%');
  });

  it('matches a typed barcode exactly as well', () => {
    const q = render('5900259000002', true)!;
    expect(q.sql).toContain('barcode = $');
    expect(q.params.at(-1)).toBe('5900259000002');
  });

  it('keeps LIKE wildcards literal', () => {
    expect(escapeLike('50%_off')).toBe('50\\%\\_off');
    expect(render('50%')!.params[0]).toBe('%50\\%%');
  });
});

describe('searchVariants', () => {
  it('reads Latin diacritics as Cyrillic', () => {
    expect(searchVariants('čokolada')).toContain('чоколада');
    expect(searchVariants('šampon')).toContain('шампон');
  });
});

describe('parseFilterKeys / pageBounds', () => {
  it('keeps known keys once', () => {
    expect(parseFilterKeys('noSize,bogus,noSize,noEnglish', ['noSize', 'noEnglish'] as const)).toEqual(['noSize', 'noEnglish']);
  });

  it('clamps paging', () => {
    expect(pageBounds(undefined, undefined)).toEqual({ limit: 50, offset: 0 });
    expect(pageBounds('1000', '-3')).toEqual({ limit: 200, offset: 0 });
  });
});
