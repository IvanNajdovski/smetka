import { BadRequestException, Inject, Injectable, NotFoundException } from '@nestjs/common';
import { sql, type SQL } from 'drizzle-orm';

import { GoldAdminFilterEnum } from '@smetka/shared-types';
import type {
  GoldStatusEnum,
  IAdminGoldDetail,
  IAdminGoldMember,
  IAdminGoldPackItem,
  IAdminGoldPackRef,
  IAdminGoldRow,
  IAdminLinkCheck,
  IAdminPage,
  IGoldWarning,
  SaleTypeEnum,
  SetKindEnum,
  SilverCheckStatusEnum,
} from '@smetka/shared-types';
import type {
  TAdminGoldListQuery,
  TCreateGoldPackItemInput,
  TUpdateAdminGoldInput,
  TUpdateGoldPackItemInput,
} from '@smetka/validation';

import type { TDrizzleDB } from '../database/drizzle.provider.js';
import { filterCountColumns, nameSearch, parseFilterKeys, splitCounts, whereAll } from '../../common/search/admin-search.helpers.js';
import { linkListing, splitListing, splitListings } from '../../common/gold-links/gold-links.helpers.js';
import { GOLD_FILTERS, GOLD_FILTER_SQL, GOLD_IMAGE_FLAGS_JOIN, GOLD_WARNINGS_JOIN, OPEN_WARNING_SQL } from './gold-admin.constants.js';

type TGoldRow = {
  id: string;
  canonical_name: string;
  canonical_name_en: string | null;
  brand_id: string | null;
  brand_name: string | null;
  category_id: string | null;
  category_name: string | null;
  department_name: string | null;
  size_value: string | null;
  size_unit: string | null;
  unit_type: string | null;
  package_size: number;
  image_url: string | null;
  status: string;
  release_blockers: string[] | null;
  chains: number;
  listings: number;
  /** the list query's images, in order (absent on the detail query) */
  gallery?: { id: string; url: string }[];
  warnings?: IGoldWarning[];
};

const num = (v: string | number | null | undefined) => (v == null ? undefined : Number(v));
const opt = <T>(v: T | null | undefined) => v ?? undefined;
const toPackRef = (r: { id: string; canonical_name: string; image_url: string | null }): IAdminGoldPackRef => ({
  id: r.id,
  canonicalName: r.canonical_name,
  imageUrl: opt(r.image_url),
});

const toGoldRow = (r: TGoldRow): IAdminGoldRow => ({
  id: r.id,
  canonicalName: r.canonical_name,
  canonicalNameEn: opt(r.canonical_name_en),
  brandId: opt(r.brand_id),
  brandName: opt(r.brand_name),
  categoryId: opt(r.category_id),
  categoryName: opt(r.category_name),
  departmentName: opt(r.department_name),
  sizeValue: num(r.size_value),
  sizeUnit: opt(r.size_unit),
  unitType: opt(r.unit_type),
  packageSize: r.package_size,
  imageUrl: opt(r.image_url),
  status: r.status as GoldStatusEnum,
  releaseBlockers: opt(r.release_blockers),
  chainCount: r.chains,
  listingCount: r.listings,
  gallery: r.gallery,
  warnings: r.warnings,
});

const SELECT = sql.raw(`
  g.id, g.canonical_name, g.canonical_name_en, g.brand_id, b.canonical_name brand_name, g.category_id, c.name category_name,
  coalesce(d.name, case when c.parent_id is null then c.name end) department_name,
  g.size_value::text size_value, g.size_unit, g.unit_type::text unit_type, g.package_size, g.image_url, g.status::text status,
  g.release_blockers, m.chains, m.listings, w.newest warned_at`);
const FROM = sql.raw(`
  from gold_products g
  left join brands b on b.id = g.brand_id
  left join categories c on c.id = g.category_id
  left join categories d on d.id = c.parent_id
  -- chains and listings per product in one grouped pass (a lateral count
  -- per product took over a second on the unfiltered list)
  left join (
    select l.gold_product_id, count(distinct s.chain_id)::int chains, count(*)::int listings,
           count(*) filter (where s.check_status = 'flagged')::int flagged
    from silver_products_gold_product l join silver_products s on s.id = l.silver_product_id
    group by 1) mc on mc.gold_product_id = g.id
  cross join lateral (
    select coalesce(mc.chains, 0) chains, coalesce(mc.listings, 0) listings, coalesce(mc.flagged, 0) flagged) m
  ${GOLD_IMAGE_FLAGS_JOIN}
  ${GOLD_WARNINGS_JOIN}`);

/** the search: the product's names, its listings' raw strings and names,
 *  the brand's names; a typed code matches its barcodes */
export const goldSearch = (term?: string): SQL | undefined =>
  nameSearch(
    term,
    [
      (p) => sql`g.canonical_name ilike ${p}`,
      (p) => sql`g.canonical_name_en ilike ${p}`,
      (p) => sql`b.canonical_name ilike ${p}`,
      (p) => sql`b.canonical_name_en ilike ${p}`,
      (p) => sql`exists (select 1 from silver_products_gold_product l join silver_products s on s.id = l.silver_product_id
                 where l.gold_product_id = g.id and (s.raw_string ilike ${p} or s.canonical_name_en ilike ${p}))`,
    ],
    [
      (c) => sql`exists (select 1 from gold_product_barcodes gb where gb.gold_product_id = g.id and gb.barcode = ${c})`,
      (c) => sql`g.barcode = ${c}`,
    ],
  );

@Injectable()
export class GoldAdminService {
  constructor(@Inject('DRIZZLE_DB') private readonly db: TDrizzleDB) {}

  async list(q: TAdminGoldListQuery): Promise<IAdminPage<IAdminGoldRow, GoldAdminFilterEnum>> {
    const filters = parseFilterKeys(q.filter, GOLD_FILTERS);
    const conditions: SQL[] = [];
    const search = goldSearch(q.search);
    if (search) conditions.push(search);
    for (const f of filters) conditions.push(sql.raw(GOLD_FILTER_SQL[f]));
    const where = whereAll(conditions);
    const newest = q.sort === 'warning';
    const [rows, [countRow]] = await Promise.all([
      // every image and warning of the page's rows, aggregated after the page is cut
      this.db.execute<TGoldRow>(sql`
        select p.*, coalesce((
          select json_agg(json_build_object('id', i.id, 'url', i.url) order by i.position, i.created_at)
          from gold_product_images i where i.gold_product_id = p.id), '[]'::json) gallery,
          coalesce((
          select json_agg(json_build_object('kind', k.kind, 'score', k.score, 'since', k.since, 'evidence', k.evidence) order by k.newest desc, k.score desc)
          from (select f.kind, max(f.score)::float8 score, max(f.first_seen_day)::text since, max(f.created_at) newest,
              (array_agg(f.evidence order by f.score desc))[1] evidence from gold_audit_findings f
            where (f.gold_product_id = p.id or f.other_gold_product_id = p.id) and ${sql.raw(OPEN_WARNING_SQL)}
            group by f.kind) k), '[]'::json) warnings
        from (
          select ${SELECT} ${FROM} ${where}
          order by ${newest ? sql`w.newest desc nulls last,` : sql``} m.chains desc, m.listings desc, g.canonical_name, g.id
          limit ${q.limit} offset ${q.offset}) p
        order by ${newest ? sql`p.warned_at desc nulls last,` : sql``} p.chains desc, p.listings desc, p.canonical_name, p.id`),
      this.db.execute<Record<string, number>>(sql`select ${filterCountColumns(GOLD_FILTER_SQL)} ${FROM} ${where}`),
    ]);
    return { items: [...rows].map(toGoldRow), ...splitCounts<GoldAdminFilterEnum>(countRow) };
  }

  async get(id: string): Promise<IAdminGoldDetail> {
    const [row] = await this.db.execute<
      TGoldRow & { variant: string | null; sale_type: string; bonus_value: string | null; set_kind: string | null; barcode: string | null }
    >(sql`
      select ${SELECT}, g.variant, g.sale_type::text sale_type, g.bonus_value::text bonus_value, g.set_kind, g.barcode
      ${FROM} where g.id = ${id}`);
    if (!row) throw new NotFoundException('Gold product not found');
    const [barcodes, images, members, packItems, inPacks] = await Promise.all([
      this.db.execute<{ barcode: string }>(sql`
        select barcode from gold_product_barcodes where gold_product_id = ${id} order by barcode`),
      this.db.execute<{
        id: string;
        url: string;
        position: number;
        source: string;
        source_url: string | null;
        replace_reason: string | null;
      }>(sql`
        select id, url, position, source, source_url, replace_reason from gold_product_images
        where gold_product_id = ${id} order by position, created_at`),
      this.members(id),
      this.packItems(id),
      this.db.execute<{ id: string; canonical_name: string; image_url: string | null }>(sql`
        select distinct p.id, p.canonical_name, p.image_url from gold_pack_items i
        join gold_products p on p.id = i.pack_gold_product_id
        where i.item_gold_product_id = ${id} order by p.canonical_name`),
    ]);
    const codes = new Set([...barcodes].map((b) => b.barcode));
    if (row.barcode) codes.add(row.barcode);
    return {
      ...toGoldRow(row),
      variant: opt(row.variant),
      saleType: row.sale_type as SaleTypeEnum,
      bonusValue: num(row.bonus_value),
      setKind: opt(row.set_kind) as SetKindEnum | undefined,
      barcodes: [...codes].sort(),
      images: [...images].map((i) => ({
        id: i.id,
        url: i.url,
        position: i.position,
        source: i.source,
        sourceUrl: opt(i.source_url),
        replaceReason: opt(i.replace_reason),
      })),
      members,
      packItems,
      inPacks: [...inPacks].map(toPackRef),
    };
  }

  private async packItems(packId: string): Promise<IAdminGoldPackItem[]> {
    const rows = await this.db.execute<{
      id: string;
      label: string;
      quantity: number;
      position: number;
      source_url: string | null;
      item_id: string | null;
      item_name: string | null;
      item_image_url: string | null;
    }>(sql`
      select i.id, i.label, i.quantity, i.position, i.source_url,
        g.id item_id, g.canonical_name item_name, g.image_url item_image_url
      from gold_pack_items i left join gold_products g on g.id = i.item_gold_product_id
      where i.pack_gold_product_id = ${packId} order by i.position, i.created_at`);
    return [...rows].map((r) => ({
      id: r.id,
      label: r.label,
      quantity: r.quantity,
      position: r.position,
      sourceUrl: opt(r.source_url),
      item: r.item_id ? toPackRef({ id: r.item_id, canonical_name: r.item_name!, image_url: r.item_image_url }) : undefined,
    }));
  }

  /** Pack contents: a new line goes last */
  async addPackItem(packId: string, body: TCreateGoldPackItemInput, userId: string): Promise<IAdminGoldDetail> {
    await this.assertPackItemTarget(packId, body.itemGoldProductId);
    await this.db.execute(sql`
      insert into gold_pack_items (pack_gold_product_id, item_gold_product_id, label, quantity, position, source_url, created_by)
      select ${packId}, ${body.itemGoldProductId ?? null}, ${body.label}, ${body.quantity}, coalesce(max(position) + 1, 0),
        ${body.sourceUrl ?? null}, ${userId}
      from gold_pack_items where pack_gold_product_id = ${packId}`);
    return this.get(packId);
  }

  async updatePackItem(packId: string, itemId: string, body: TUpdateGoldPackItemInput): Promise<IAdminGoldDetail> {
    if (body.itemGoldProductId) await this.assertPackItemTarget(packId, body.itemGoldProductId);
    const sets: SQL[] = [];
    if (body.label !== undefined) sets.push(sql`label = ${body.label}`);
    if (body.quantity !== undefined) sets.push(sql`quantity = ${body.quantity}`);
    if (body.itemGoldProductId !== undefined) sets.push(sql`item_gold_product_id = ${body.itemGoldProductId}`);
    const done = await this.db.execute(sql`
      update gold_pack_items set ${sql.join(sets, sql`, `)}
      where id = ${itemId} and pack_gold_product_id = ${packId} returning id`);
    if (!done.length) throw new NotFoundException('Pack line not found');
    return this.get(packId);
  }

  async deletePackItem(packId: string, itemId: string): Promise<IAdminGoldDetail> {
    const done = await this.db.execute(sql`
      delete from gold_pack_items where id = ${itemId} and pack_gold_product_id = ${packId} returning id`);
    if (!done.length) throw new NotFoundException('Pack line not found');
    return this.get(packId);
  }

  private async assertPackItemTarget(packId: string, itemId: string | null | undefined): Promise<void> {
    const [pack] = await this.db.execute(sql`select 1 from gold_products where id = ${packId}`);
    if (!pack) throw new NotFoundException('Gold product not found');
    if (!itemId) return;
    if (itemId === packId) throw new BadRequestException('A pack cannot hold itself');
    const [item] = await this.db.execute(sql`select 1 from gold_products where id = ${itemId}`);
    if (!item) throw new BadRequestException('The linked product was not found');
  }

  private async members(goldProductId: string): Promise<IAdminGoldMember[]> {
    const rows = await this.db.execute<{
      silver_product_id: string;
      chain_slug: string;
      chain_name: string;
      raw_string: string;
      canonical_name: string;
      brand_name: string | null;
      size_value: string | null;
      size_unit: string | null;
      source: string;
      check_status: string | null;
      check_blockers: string[] | null;
      min_price: string | null;
      max_price: string | null;
    }>(sql`
      select s.id silver_product_id, ch.slug chain_slug, ch.name chain_name, s.raw_string, s.canonical_name,
        b.canonical_name brand_name, s.size_value::text size_value, s.size_unit, l.source, s.check_status::text check_status,
        s.check_blockers, pr.min_price, pr.max_price
      from silver_products_gold_product l
      join silver_products s on s.id = l.silver_product_id
      join chains ch on ch.id = s.chain_id
      left join brands b on b.id = s.brand_id
      -- the prices on the listing's latest day, across the chain's stores
      left join lateral (
        select min(price)::text min_price, max(price)::text max_price from (
          select p.price, ps.last_seen, max(ps.last_seen) over () latest
          from raw_products rp join prices p on p.raw_product_id = rp.id
          join price_stores ps on ps.price_id = p.id
          where rp.silver_product_id = s.id) z
        where last_seen = latest) pr on true
      where l.gold_product_id = ${goldProductId}
      order by ch.name, s.raw_string`);
    return [...rows].map((r) => ({
      silverProductId: r.silver_product_id,
      chainSlug: r.chain_slug,
      chainName: r.chain_name,
      rawString: r.raw_string,
      canonicalName: r.canonical_name,
      brandName: opt(r.brand_name),
      sizeValue: num(r.size_value),
      sizeUnit: opt(r.size_unit),
      source: r.source,
      checkStatus: opt(r.check_status) as SilverCheckStatusEnum | undefined,
      checkBlockers: opt(r.check_blockers),
      minPrice: num(r.min_price),
      maxPrice: num(r.max_price),
    }));
  }

  async update(id: string, body: TUpdateAdminGoldInput): Promise<IAdminGoldDetail> {
    const sets: SQL[] = [];
    if (body.canonicalName !== undefined) sets.push(sql`canonical_name = ${body.canonicalName}`);
    if (body.canonicalNameEn !== undefined) sets.push(sql`canonical_name_en = ${body.canonicalNameEn || null}`);
    if (body.brandId !== undefined) {
      if (body.brandId) {
        const [brand] = await this.db.execute(sql`select 1 from brands where id = ${body.brandId}`);
        if (!brand) throw new BadRequestException('Brand not found');
      }
      sets.push(sql`brand_id = ${body.brandId}`);
    }
    if (body.categoryId !== undefined) {
      const [c] = await this.db.execute(sql`select 1 from categories where id = ${body.categoryId} and parent_id is not null`);
      if (!c) throw new BadRequestException('Pick a subcategory');
      sets.push(sql`category_id = ${body.categoryId}`);
    }
    if (body.variant !== undefined) sets.push(sql`variant = ${body.variant || null}`);
    let sizeChanged = false;
    for (const [column, value] of Object.entries({ size_value: body.sizeValue, size_unit: body.sizeUnit })) {
      if (value !== undefined) {
        sets.push(sql`${sql.identifier(column)} = ${value}`);
        sizeChanged = true;
      }
    }
    if (body.packageSize !== undefined) {
      sets.push(sql`package_size = ${body.packageSize ?? 1}`);
      sizeChanged = true;
    }
    if (body.unitType !== undefined) {
      sets.push(sql`unit_type = ${body.unitType}::product_unit_type`);
      sizeChanged = true;
    }
    if (sizeChanged) sets.push(sql`bonus_value = null`);
    if (body.saleType !== undefined) sets.push(sql`sale_type = ${body.saleType}`);
    if (sets.length) {
      const updated = await this.db.execute<{ id: string }>(sql`
        update gold_products set ${sql.join(sets, sql`, `)} where id = ${id} returning id`);
      if (![...updated].length) throw new NotFoundException('Gold product not found');
    }
    return this.get(id);
  }

  /** what linking `silverProductId` into this product would change */
  async linkCheck(goldProductId: string, silverProductId: string): Promise<IAdminLinkCheck> {
    const [r] = await this.db.execute<{
      g_size: string | null;
      g_unit: string | null;
      g_pack: number | null;
      s_size: string | null;
      s_unit: string | null;
      s_pack: number | null;
      g_brand: string | null;
      s_brand: string | null;
      g_maker: string | null;
      s_maker: string | null;
      g_brand_name: string | null;
      s_brand_name: string | null;
      from_id: string | null;
      from_name: string | null;
      from_n: number | null;
    }>(sql`
      select g.size_value::text g_size, g.size_unit g_unit, g.package_size g_pack,
        s.size_value::text s_size, s.size_unit s_unit, s.package_size s_pack,
        g.brand_id g_brand, s.brand_id s_brand, gb.manufacturer_id g_maker, sb.manufacturer_id s_maker,
        gb.canonical_name g_brand_name, sb.canonical_name s_brand_name,
        l.gold_product_id from_id, fg.canonical_name from_name,
        (select count(*)::int from silver_products_gold_product l2 where l2.gold_product_id = l.gold_product_id) from_n
      from gold_products g, silver_products s
      left join brands sb on sb.id = s.brand_id
      left join silver_products_gold_product l on l.silver_product_id = s.id
      left join gold_products fg on fg.id = l.gold_product_id
      left join brands gb on gb.id = (select brand_id from gold_products where id = ${goldProductId})
      where g.id = ${goldProductId} and s.id = ${silverProductId}`);
    if (!r) throw new NotFoundException('Gold product or listing not found');
    const warnings: string[] = [];
    const size = (v: string | null, u: string | null, p: number | null) =>
      v == null ? 'no size' : `${(p ?? 1) > 1 ? `${p}× ` : ''}${Number(v)} ${u ?? ''}`.trim();
    if (size(r.g_size, r.g_unit, r.g_pack) !== size(r.s_size, r.s_unit, r.s_pack)) {
      warnings.push(`Size differs: product ${size(r.g_size, r.g_unit, r.g_pack)}, listing ${size(r.s_size, r.s_unit, r.s_pack)}`);
    }
    const sameFamily = r.g_brand === r.s_brand || (r.g_maker != null && r.g_maker === r.s_maker);
    if (r.g_brand && r.s_brand && !sameFamily) {
      warnings.push(`Brand differs: product ${r.g_brand_name}, listing ${r.s_brand_name}`);
    }
    if (r.from_id === goldProductId) warnings.push('The listing is already in this product');
    return {
      warnings,
      fromGoldId: opt(r.from_id),
      fromGoldName: opt(r.from_name),
      needsMerge: r.from_id != null && r.from_id !== goldProductId && (r.from_n ?? 0) < 2,
    };
  }

  async link(goldProductId: string, silverProductId: string): Promise<IAdminGoldDetail> {
    await this.db.transaction((tx) => linkListing(tx, silverProductId, goldProductId));
    return this.get(goldProductId);
  }

  /** the listing leaves for a gold product of its own */
  async unlink(goldProductId: string, silverProductId: string): Promise<{ goldProductId: string }> {
    const [link] = await this.db.execute(sql`
      select 1 from silver_products_gold_product where gold_product_id = ${goldProductId} and silver_product_id = ${silverProductId}`);
    if (!link) throw new NotFoundException('The listing is not in this gold product');
    const { goldProductId: created } = await this.db.transaction((tx) => splitListing(tx, silverProductId));
    return { goldProductId: created };
  }

  /** several listings leave together for one new gold product */
  split(goldProductId: string, silverProductIds: string[]): Promise<{ goldProductId: string }> {
    return this.db.transaction((tx) => splitListings(tx, goldProductId, silverProductIds));
  }
}
