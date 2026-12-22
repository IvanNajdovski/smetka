import { BadRequestException, NotFoundException } from '@nestjs/common';
import { sql } from 'drizzle-orm';

import type { TDrizzleDB } from '../../modules/database/drizzle.provider.js';

/** a database or an open transaction: these helpers run inside the
 *  caller's transaction */
export type TSqlRunner = Pick<TDrizzleDB, 'execute'>;

/** a gold product's brand (only when every branded listing agrees) and
 *  category (the most common one, ties keep the current), as
 *  build_gold_products.recompute_gold_attributes does after a merge */
export async function recomputeGoldAttributes(db: TSqlRunner, goldProductId: string): Promise<void> {
  await db.execute(sql`
    update gold_products g set
      brand_id = (select case when count(distinct s.brand_id) = 1 then min(s.brand_id::text)::uuid end
                  from silver_products_gold_product l join silver_products s on s.id = l.silver_product_id
                  where l.gold_product_id = g.id and s.brand_id is not null),
      category_id = coalesce((select s.category_id
                  from silver_products_gold_product l join silver_products s on s.id = l.silver_product_id
                  where l.gold_product_id = g.id and s.category_id is not null
                  group by s.category_id order by count(*) desc, (s.category_id = g.category_id) desc limit 1),
                  g.category_id)
    where g.id = ${goldProductId}
  `);
}

/** records that two gold products must never merge (a person split them),
 *  the pair apply_gold_merge()'s rejected_pair() refuses */
export async function recordRejectedPair(db: TSqlRunner, a: string, b: string): Promise<void> {
  const [candidate] = await db.execute<{ id: string }>(sql`
    insert into gold_merge_candidates (source, status) values ('manual', 'rejected') returning id
  `);
  await db.execute(sql`
    insert into gold_merge_candidate_members (merge_candidate_id, gold_product_id)
    values (${candidate.id}, ${a}), (${candidate.id}, ${b})
  `);
}

async function currentLink(db: TSqlRunner, silverProductId: string) {
  const [link] = await db.execute<{ gid: string; n: number }>(sql`
    select l.gold_product_id gid,
      (select count(*)::int from silver_products_gold_product l2 where l2.gold_product_id = l.gold_product_id) n
    from silver_products_gold_product l where l.silver_product_id = ${silverProductId}
  `);
  return link;
}

/** split: the chosen listings of one gold product leave it together, for
 *  one new product built from the first one's fields. Their links become a
 *  person's (`manual`, which no cleanup undoes), the two products never
 *  merge back, and both get brand and category recomputed. At least one
 *  listing has to stay behind. Returns the new gold product's id. */
export async function splitListings(
  db: TSqlRunner,
  goldProductId: string,
  silverProductIds: string[],
): Promise<{ goldProductId: string }> {
  const ids = [...new Set(silverProductIds)];
  if (!ids.length) throw new BadRequestException('Pick the listings to split off');
  const rows = await db.execute<{ silver_product_id: string }>(sql`
    select silver_product_id from silver_products_gold_product where gold_product_id = ${goldProductId}`);
  const members = new Set([...rows].map((r) => r.silver_product_id));
  if (!members.size) throw new NotFoundException('Gold product not found or empty');
  const outsiders = ids.filter((id) => !members.has(id));
  if (outsiders.length) throw new BadRequestException('Some of those listings are not in this gold product');
  if (ids.length >= members.size) throw new BadRequestException('Leave at least one listing in the product: splitting off all of them changes nothing');
  const [created] = await db.execute<{ id: string }>(sql`
    insert into gold_products (brand_id, category_id, variant, size_value, size_unit, unit_type, package_size, sale_type,
      canonical_name, canonical_name_en)
    select brand_id, category_id, variant, size_value, size_unit, unit_type, coalesce(package_size, 1), sale_type,
      canonical_name, canonical_name_en
    from silver_products where id = ${ids[0]}
    returning id
  `);
  await db.execute(sql`
    update silver_products_gold_product
    set gold_product_id = ${created.id}, source = 'manual', previous_gold_product_id = ${goldProductId}, moved_at = now()
    where gold_product_id = ${goldProductId} and silver_product_id in ${sql`(${sql.join(ids.map((id) => sql`${id}::uuid`), sql`, `)})`}
  `);
  await recordRejectedPair(db, goldProductId, created.id);
  await recomputeGoldAttributes(db, goldProductId);
  await recomputeGoldAttributes(db, created.id);
  return { goldProductId: created.id };
}

/** merge: every other product's listings, barcodes, images (after the
 *  keeper's, duplicates dropped), image suggestions, nutrition facts (when
 *  the keeper has none) and users' stats and receipt lines move onto the
 *  keeper, and the emptied products are deleted, as the pipeline's
 *  apply_gold_merge() does. A released product merged into a pending one
 *  keeps the keeper live. The links stay as they were (a person's merge of
 *  products, not of listings); the keeper's brand and category are
 *  recomputed. Returns how many products were merged in. */
export async function mergeGold(db: TSqlRunner, keeperId: string, memberIds: string[]): Promise<number> {
  const [keeper] = await db.execute(sql`select 1 from gold_products where id = ${keeperId}`);
  if (!keeper) throw new NotFoundException('The product to keep was not found');
  let merged = 0;
  for (const memberId of new Set(memberIds)) {
    if (memberId === keeperId) continue;
    const [member] = await db.execute(sql`select 1 from gold_products where id = ${memberId}`);
    if (!member) continue;
    await db.execute(sql`update silver_products_gold_product set gold_product_id = ${keeperId} where gold_product_id = ${memberId}`);
    await db.execute(sql`
      delete from gold_product_barcodes f where f.gold_product_id = ${memberId}
      and exists (select 1 from gold_product_barcodes k where k.gold_product_id = ${keeperId} and k.barcode = f.barcode)`);
    await db.execute(sql`update gold_product_barcodes set gold_product_id = ${keeperId} where gold_product_id = ${memberId}`);
    await db.execute(sql`update barcode_sightings set gold_product_id = ${keeperId} where gold_product_id = ${memberId}`);
    // label data named by product (0098), unless the keeper has that source's
    await db.execute(sql`
      delete from product_label_data f where f.gold_product_id = ${memberId}
      and exists (select 1 from product_label_data k where k.gold_product_id = ${keeperId} and k.source = f.source)`);
    await db.execute(sql`update product_label_data set gold_product_id = ${keeperId} where gold_product_id = ${memberId}`);
    await db.execute(sql`
      delete from gold_product_images f where f.gold_product_id = ${memberId}
      and exists (select 1 from gold_product_images k where k.gold_product_id = ${keeperId} and k.url = f.url)`);
    await db.execute(sql`
      with base as (select coalesce(max(position) + 1, 0) b from gold_product_images where gold_product_id = ${keeperId}),
           ordered as (select id, row_number() over (order by position, created_at) - 1 n
                       from gold_product_images where gold_product_id = ${memberId})
      update gold_product_images i set gold_product_id = ${keeperId}, position = base.b + o.n
      from ordered o, base where o.id = i.id`);
    await db.execute(sql`
      update gold_image_suggestions f set gold_product_id = ${keeperId} where f.gold_product_id = ${memberId}
      and not exists (select 1 from gold_image_suggestions k where k.gold_product_id = ${keeperId} and k.source_url = f.source_url)`);
    await db.execute(sql`
      update gold_product_dietary set gold_product_id = ${keeperId} where gold_product_id = ${memberId}
      and not exists (select 1 from gold_product_dietary k where k.gold_product_id = ${keeperId})`);
    await db.execute(sql`
      delete from user_product_stats f where f.gold_product_id = ${memberId}
      and exists (select 1 from user_product_stats k where k.gold_product_id = ${keeperId} and k.user_id = f.user_id)`);
    await db.execute(sql`update user_product_stats set gold_product_id = ${keeperId} where gold_product_id = ${memberId}`);
    await db.execute(sql`update receipt_lines set gold_product_id = ${keeperId} where gold_product_id = ${memberId}`);
    await db.execute(sql`update notification_log set gold_product_id = ${keeperId} where gold_product_id = ${memberId}`);
    // seasonal-collection corrections (0106), unless the keeper has its own
    await db.execute(sql`
      update collection_products f set gold_product_id = ${keeperId} where f.gold_product_id = ${memberId}
      and not exists (select 1 from collection_products k where k.gold_product_id = ${keeperId} and k.collection_slug = f.collection_slug)`);
    // pack contents (0101): the member's own lines, and lines naming it as an item
    await db.execute(sql`update gold_pack_items set pack_gold_product_id = ${keeperId} where pack_gold_product_id = ${memberId}`);
    await db.execute(sql`
      update gold_pack_items set item_gold_product_id = case when pack_gold_product_id = ${keeperId} then null else ${keeperId}::uuid end
      where item_gold_product_id = ${memberId}`);
    await db.execute(sql`update gold_merge_candidates set keeper_gold_product_id = ${keeperId} where keeper_gold_product_id = ${memberId}`);
    await db.execute(sql`
      update gold_products k set status = 'released', release_blockers = null,
        released_at = coalesce(k.released_at, m.released_at, now())
      from gold_products m where k.id = ${keeperId} and m.id = ${memberId} and m.status = 'released' and k.status <> 'released'`);
    await db.execute(sql`select record_list_product_merge(${memberId}, ${keeperId})`);
    await db.execute(sql`delete from gold_products where id = ${memberId}`);
    merged += 1;
  }
  if (merged) await recomputeGoldAttributes(db, keeperId);
  return merged;
}

/** unlink: the listing leaves its gold product for a new one of its own
 *  (built from the listing's own fields), the link becomes a person's
 *  (`manual`, which no cleanup undoes), the two never merge back, and the
 *  product it left gets its brand and category recomputed. The only
 *  listing of a product can't leave it. Returns the new gold product's id. */
export async function splitListing(db: TSqlRunner, silverProductId: string): Promise<{ fromGoldId: string; goldProductId: string }> {
  const link = await currentLink(db, silverProductId);
  if (!link) throw new NotFoundException('Listing is not in a gold product');
  if (link.n < 2) throw new BadRequestException('The only listing of its gold product: nothing to split from');
  const [created] = await db.execute<{ id: string }>(sql`
    insert into gold_products (brand_id, category_id, variant, size_value, size_unit, unit_type, package_size, sale_type,
      canonical_name, canonical_name_en)
    select brand_id, category_id, variant, size_value, size_unit, unit_type, coalesce(package_size, 1), sale_type,
      canonical_name, canonical_name_en
    from silver_products where id = ${silverProductId}
    returning id
  `);
  await db.execute(sql`
    update silver_products_gold_product
    set gold_product_id = ${created.id}, source = 'manual', previous_gold_product_id = ${link.gid}, moved_at = now()
    where silver_product_id = ${silverProductId}
  `);
  await recordRejectedPair(db, link.gid, created.id);
  await recomputeGoldAttributes(db, link.gid);
  return { fromGoldId: link.gid, goldProductId: created.id };
}

/** link: puts a listing into `goldProductId` as a person's link
 *  (`manual`). A listing already in another gold product moves, and both
 *  products get brand and category recomputed; the trigger
 *  silver_check_on_link sets its check back to pending. A listing that is
 *  the only one of its product would leave that product empty: merging the
 *  products is the move for that (it carries images and barcodes). */
export async function linkListing(
  db: TSqlRunner,
  silverProductId: string,
  goldProductId: string,
): Promise<{ fromGoldId?: string }> {
  const [target] = await db.execute<{ id: string }>(sql`select id from gold_products where id = ${goldProductId}`);
  if (!target) throw new NotFoundException('Gold product not found');
  const [listing] = await db.execute<{ id: string }>(sql`select id from silver_products where id = ${silverProductId}`);
  if (!listing) throw new NotFoundException('Listing not found');
  const link = await currentLink(db, silverProductId);
  if (link?.gid === goldProductId) throw new BadRequestException('The listing is already in this gold product');
  if (link && link.n < 2) {
    throw new BadRequestException(
      'This listing is the only one of its gold product: merge that product into this one instead, so its images and barcodes come along',
    );
  }
  if (link) {
    await db.execute(sql`
      update silver_products_gold_product
      set gold_product_id = ${goldProductId}, source = 'manual', confidence = 1,
        previous_gold_product_id = ${link.gid}, moved_at = now()
      where silver_product_id = ${silverProductId}
    `);
    await recomputeGoldAttributes(db, link.gid);
  } else {
    await db.execute(sql`
      insert into silver_products_gold_product (gold_product_id, silver_product_id, confidence, source)
      values (${goldProductId}, ${silverProductId}, 1, 'manual')
    `);
  }
  await recomputeGoldAttributes(db, goldProductId);
  return { fromGoldId: link?.gid };
}
