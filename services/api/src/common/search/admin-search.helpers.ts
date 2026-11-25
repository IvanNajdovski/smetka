import { sql, type SQL } from 'drizzle-orm';

import { searchVariants } from './mk-translit.helpers.js';

/** one searchable text of a row, given a LIKE pattern: a column
 *  (`(p) => sql\`g.canonical_name ilike ${p}\``) or an exists over a
 *  related table (members' raw strings, translations in every locale) */
export type TSearchField = (pattern: string) => SQL;
/** an exact code match (barcode, chain code), given the typed digits */
export type TExactField = (code: string) => SQL;

/** LIKE wildcards in a typed term are literal */
export const escapeLike = (text: string): string => text.replace(/[\\%_]/g, (c) => `\\${c}`);

const MAX_WORDS = 8;
// a typed code worth an exact lookup: dm's 6-digit SKUs, EAN-8/13, GTIN-14
const CODE_RE = /^\d{6,14}$/;

/** the admin's search: every word of `term` must appear in at least one of
 *  `fields`, in the script it was typed in or the other one ("milka" finds
 *  МИЛКА, "шампон" finds "SAMPON"), so a Macedonian, English or translated
 *  name all find the row. A term of digits only also matches `exact`
 *  fields. Undefined when there's nothing to search for. */
export function nameSearch(term: string | undefined, fields: TSearchField[], exact: TExactField[] = []): SQL | undefined {
  const trimmed = (term ?? '').trim();
  if (!trimmed || !fields.length) return undefined;
  const words = trimmed.toLowerCase().split(/\s+/).filter(Boolean).slice(0, MAX_WORDS);
  const byWords = sql.join(
    words.map((word) => {
      const patterns = searchVariants(word).map((v) => `%${escapeLike(v)}%`);
      return sql`(${sql.join(
        patterns.flatMap((p) => fields.map((field) => field(p))),
        sql` or `,
      )})`;
    }),
    sql` and `,
  );
  if (exact.length && CODE_RE.test(trimmed)) {
    return sql`((${byWords}) or ${sql.join(
      exact.map((field) => field(trimmed)),
      sql` or `,
    )})`;
  }
  return sql`(${byWords})`;
}

/** quick-filter keys from a comma list, only the ones `allowed` knows */
export function parseFilterKeys<T extends string>(raw: string | undefined, allowed: readonly T[]): T[] {
  if (!raw) return [];
  const known = new Set<string>(allowed);
  return [...new Set(raw.split(',').map((k) => k.trim()))].filter((k): k is T => known.has(k));
}

/** page bounds from query strings: limit 1..200 (default 50), offset >= 0 */
export function pageBounds(limit?: string | number, offset?: string | number): { limit: number; offset: number } {
  const l = Number(limit);
  const o = Number(offset);
  return {
    limit: Number.isFinite(l) && l >= 1 ? Math.min(Math.floor(l), 200) : 50,
    offset: Number.isFinite(o) && o >= 0 ? Math.floor(o) : 0,
  };
}

/** `where a and b…`, or nothing */
export const whereAll = (conditions: (SQL | undefined)[]): SQL => {
  const present = conditions.filter((c): c is SQL => c !== undefined);
  return present.length ? sql`where ${sql.join(present, sql` and `)}` : sql``;
};

/** the select list of a page's count query: `count(*) as total` and one
 *  `count(*) filter (where …) as "<key>"` per quick filter */
export const filterCountColumns = <T extends string>(filters: Record<T, string>): SQL =>
  sql.join(
    [
      sql`count(*)::int as total`,
      ...(Object.entries(filters) as [T, string][]).map(
        ([key, condition]) => sql`count(*) filter (where ${sql.raw(condition)})::int as ${sql.identifier(key)}`,
      ),
    ],
    sql`, `,
  );

/** the count query's row as `{ total, filterCounts }` */
export const splitCounts = <F extends string>(row: Record<string, number> | undefined) => {
  const { total = 0, ...filterCounts } = row ?? {};
  return { total, filterCounts: filterCounts as Partial<Record<F, number>> };
};
