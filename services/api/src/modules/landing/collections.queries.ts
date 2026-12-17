import { sql, type SQL } from 'drizzle-orm';

import type { ICollectionDefinition } from './collections.constants.js';

/**
 * The ids of a collection's gold products, as a subquery for `g.id in …`:
 * what its rule picks (over g, its category c, department d and diet facts
 * dd), minus what the admin took out, plus what the admin added
 * (collection_products, migration 0106; left out while that table doesn't
 * exist). Visibility (released, photo, priced today) is the caller's.
 */
export const collectionGoldIds = (collection: ICollectionDefinition, withOverrides: boolean): SQL => {
  const byRule = sql`
    select g.id from gold_products g
    join categories c on c.id = g.category_id
    join categories d on d.id = coalesce(c.parent_id, c.id)
    left join gold_product_dietary dd on dd.gold_product_id = g.id
    where (${sql.raw(collection.rule)})`;
  if (!withOverrides) return sql`(${byRule})`;
  return sql`(
    ${byRule}
      and not exists (select 1 from collection_products o
                      where o.collection_slug = ${collection.slug} and o.gold_product_id = g.id and not o.included)
    union
    select gold_product_id from collection_products where collection_slug = ${collection.slug} and included)`;
};

/** only the rule's picks, for the admin's "by rule" column */
export const collectionRuleIds = (collection: ICollectionDefinition): SQL => collectionGoldIds(collection, false);

/** a collection's `lead` condition for one product row `g` of the compare
 *  list (true sorts it first) */
export const collectionLeadOf = (lead: string): SQL => sql`coalesce((
  select (${sql.raw(lead)}) from categories c join categories d on d.id = coalesce(c.parent_id, c.id)
  where c.id = g.category_id), false)`;
