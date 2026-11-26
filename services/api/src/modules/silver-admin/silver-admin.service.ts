import { BadRequestException, Inject, Injectable, NotFoundException } from '@nestjs/common';
import { sql, type SQL } from 'drizzle-orm';

import { OUT_OF_SCOPE_MAIN_CATEGORY_NAMES, SilverAdminFilterEnum } from '@smetka/shared-types';
import type {
  BrandMatchStatusEnum,
  IAdminPage,
  IAdminSilverDetail,
  IAdminSilverRow,
  SaleTypeEnum,
  SetKindEnum,
  SilverCheckStatusEnum,
} from '@smetka/shared-types';
import type { TAdminSilverListQuery, TUpdateAdminSilverInput } from '@smetka/validation';

import type { TDrizzleDB } from '../database/drizzle.provider.js';
import { filterCountColumns, nameSearch, parseFilterKeys, splitCounts, whereAll } from '../../common/search/admin-search.helpers.js';
import { isUniqueViolation } from '../../common/utils/postgres-error.utils.js';
import { SILVER_FILTERS, SILVER_FILTER_SQL } from './silver-admin.constants.js';

type TSilverRow = {
  id: string;
  chain_id: string;
  chain_slug: string;
  chain_name: string;
  raw_string: string;
  canonical_name: string;
  canonical_name_en: string | null;
  brand_id: string | null;
  brand_name: string | null;
  brand_status: string;
  category_id: string | null;
  category_name: string | null;
  department_name: string | null;
  size_value: string | null;
  size_unit: string | null;
  unit_type: string | null;
  package_size: number | null;
  check_status: string | null;
  gold_product_id: string | null;
  gold_name: string | null;
  canonical_name_review: string | null;
  canonical_name_en_review: string | null;
};

const num = (v: string | number | null | undefined) => (v == null ? undefined : Number(v));
const opt = <T>(v: T | null | undefined) => v ?? undefined;
const isoDay = (v: unknown) => (v == null ? undefined : v instanceof Date ? v.toISOString().slice(0, 10) : String(v).slice(0, 10));

export const toSilverRow = (r: TSilverRow): IAdminSilverRow => ({
  id: r.id,
  chainId: r.chain_id,
  chainSlug: r.chain_slug,
  chainName: r.chain_name,
  rawString: r.raw_string,
  canonicalName: r.canonical_name,
  canonicalNameEn: opt(r.canonical_name_en),
  brandId: opt(r.brand_id),
  brandName: opt(r.brand_name),
  brandStatus: r.brand_status as BrandMatchStatusEnum,
  categoryId: opt(r.category_id),
  categoryName: opt(r.category_name),
  departmentName: opt(r.department_name),
  sizeValue: num(r.size_value),
  sizeUnit: opt(r.size_unit),
  unitType: opt(r.unit_type),
  packageSize: num(r.package_size),
  checkStatus: opt(r.check_status) as SilverCheckStatusEnum | undefined,
  goldProductId: opt(r.gold_product_id),
  goldName: opt(r.gold_name),
  nameReview: opt(r.canonical_name_review),
  englishReview: opt(r.canonical_name_en_review),
});

// the columns and joins every silver query shares
const SELECT = sql.raw(`
  s.id, s.chain_id, ch.slug chain_slug, ch.name chain_name, s.raw_string, s.canonical_name, s.canonical_name_en,
  s.brand_id, b.canonical_name brand_name, s.brand_status::text brand_status, s.category_id, c.name category_name,
  coalesce(d.name, case when c.parent_id is null then c.name end) department_name,
  s.size_value::text size_value, s.size_unit, s.unit_type::text unit_type, s.package_size, s.check_status::text check_status,
  l.gold_product_id, g.canonical_name gold_name, s.canonical_name_review, s.canonical_name_en_review`);
const FROM = sql.raw(`
  from silver_products s
  join chains ch on ch.id = s.chain_id
  left join brands b on b.id = s.brand_id
  left join categories c on c.id = s.category_id
  left join categories d on d.id = c.parent_id
  left join silver_products_gold_product l on l.silver_product_id = s.id
  left join gold_products g on g.id = l.gold_product_id`);

/** the search: Macedonian and English names, the raw listing, the brand's
 *  names; a typed code matches barcode or chain code */
export const silverSearch = (term?: string): SQL | undefined =>
  nameSearch(
    term,
    [
      (p) => sql`s.canonical_name ilike ${p}`,
      (p) => sql`s.canonical_name_en ilike ${p}`,
      (p) => sql`s.raw_string ilike ${p}`,
      (p) => sql`b.canonical_name ilike ${p}`,
      (p) => sql`b.canonical_name_en ilike ${p}`,
    ],
    [(c) => sql`s.barcode = ${c}`, (c) => sql`s.chain_sku = ${c}`],
  );

@Injectable()
export class SilverAdminService {
  constructor(@Inject('DRIZZLE_DB') private readonly db: TDrizzleDB) {}

  async list(q: TAdminSilverListQuery): Promise<IAdminPage<IAdminSilverRow, SilverAdminFilterEnum>> {
    const filters = parseFilterKeys(q.filter, SILVER_FILTERS);
    const conditions: SQL[] = [];
    const search = silverSearch(q.search);
    if (search) conditions.push(search);
    if (q.chainId) conditions.push(sql`s.chain_id = ${q.chainId}`);
    for (const f of filters) conditions.push(sql.raw(SILVER_FILTER_SQL[f]));
    const where = whereAll(conditions);
    const [rows, [countRow]] = await Promise.all([
      this.db.execute<TSilverRow>(sql`
        select ${SELECT} ${FROM}
        -- chains per gold product in one grouped pass (a subquery per row
        -- in the sort took 2 s over every listing)
        left join (select l2.gold_product_id, count(distinct s2.chain_id) n from silver_products_gold_product l2
                   join silver_products s2 on s2.id = l2.silver_product_id group by 1) gc
          on gc.gold_product_id = l.gold_product_id
        ${where}
        -- the most widely sold products first: release prep works top-down
        order by gc.n desc nulls last, s.canonical_name, s.id
        limit ${q.limit} offset ${q.offset}`),
      this.db.execute<Record<string, number>>(sql`select ${filterCountColumns(SILVER_FILTER_SQL)} ${FROM} ${where}`),
    ]);
    return { items: [...rows].map(toSilverRow), ...splitCounts<SilverAdminFilterEnum>(countRow) };
  }

  async get(id: string): Promise<IAdminSilverDetail> {
    const [row] = await this.db.execute<
      TSilverRow & {
        variant: string | null;
        packaging: string | null;
        sale_type: string;
        barcode: string | null;
        chain_sku: string | null;
        bonus_value: string | null;
        set_kind: string | null;
        check_blockers: string[] | null;
        created_at: Date;
        created_by_model: string | null;
        updated_at: Date | null;
        updated_by_model: string | null;
      }
    >(sql`
      select ${SELECT}, s.variant, s.packaging, s.sale_type::text sale_type, s.barcode, s.chain_sku,
        s.bonus_value::text bonus_value, s.set_kind, s.check_blockers, s.created_at, s.created_by_model,
        s.updated_at, s.updated_by_model
      ${FROM} where s.id = ${id}`);
    if (!row) throw new NotFoundException('Silver row not found');
    // each store's latest price span of this listing
    const prices = await this.db.execute<{
      store_name: string;
      city: string;
      price: string;
      regular_price: string | null;
      is_promo: boolean;
      first_seen: string;
      last_seen: string | null;
    }>(sql`
      select distinct on (ps.store_no) st.name store_name, st.city, p.price::text price,
        p.regular_price::text regular_price, p.is_promo, ps.first_seen, ps.last_seen
      from raw_products rp
      join prices p on p.raw_product_id = rp.id
      join price_stores ps on ps.price_id = p.id
      join stores st on st.store_no = ps.store_no
      where rp.silver_product_id = ${id}
      order by ps.store_no, ps.last_seen desc, ps.first_seen desc
      limit 400`);
    return {
      ...toSilverRow(row),
      variant: opt(row.variant),
      packaging: opt(row.packaging),
      saleType: row.sale_type as SaleTypeEnum,
      barcode: opt(row.barcode),
      chainSku: opt(row.chain_sku),
      bonusValue: num(row.bonus_value),
      setKind: opt(row.set_kind) as SetKindEnum | undefined,
      checkBlockers: opt(row.check_blockers),
      createdAt: new Date(row.created_at).toISOString(),
      createdByModel: opt(row.created_by_model),
      updatedAt: row.updated_at ? new Date(row.updated_at).toISOString() : undefined,
      updatedByModel: opt(row.updated_by_model),
      prices: [...prices]
        .map((p) => ({
          storeName: p.store_name,
          city: p.city,
          price: Number(p.price),
          regularPrice: num(p.regular_price),
          isPromo: p.is_promo,
          since: isoDay(p.first_seen)!,
          until: isoDay(p.last_seen)!,
        }))
        .sort((a, b) => b.until.localeCompare(a.until) || a.price - b.price),
    };
  }

  /** a person's edit: names clear their review flags, a size change clears
   *  the bonus (bonus_values.py works it out again), "no brand" is a
   *  confirmed unbranded row */
  async update(id: string, body: TUpdateAdminSilverInput, editorId: string): Promise<IAdminSilverDetail> {
    const sets: SQL[] = [];
    if (body.canonicalName !== undefined) {
      sets.push(sql`canonical_name = ${body.canonicalName}`, sql`canonical_name_review = null`);
    }
    if (body.canonicalNameEn !== undefined) {
      sets.push(
        sql`canonical_name_en = ${body.canonicalNameEn || null}`,
        sql`canonical_name_en_review = null`,
        sql`canonical_name_en_confidence = null`,
      );
    }
    if (body.brandId !== undefined) {
      if (body.brandId) {
        await this.mustExist('brands', body.brandId, 'Brand not found');
        sets.push(sql`brand_id = ${body.brandId}`, sql`brand_status = 'matched'`);
      } else {
        sets.push(sql`brand_id = null`, sql`brand_status = 'unbranded'`);
      }
    }
    if (body.categoryId !== undefined) {
      await this.checkCategory(body.categoryId);
      sets.push(sql`category_id = ${body.categoryId}`);
    }
    const text = { variant: body.variant, packaging: body.packaging, chain_sku: body.chainSku, barcode: body.barcode };
    for (const [column, value] of Object.entries(text)) {
      if (value !== undefined) sets.push(sql`${sql.identifier(column)} = ${value || null}`);
    }
    const size = { size_value: body.sizeValue, size_unit: body.sizeUnit, package_size: body.packageSize };
    let sizeChanged = false;
    for (const [column, value] of Object.entries(size)) {
      if (value !== undefined) {
        sets.push(sql`${sql.identifier(column)} = ${value}`);
        sizeChanged = true;
      }
    }
    if (body.unitType !== undefined) {
      sets.push(sql`unit_type = ${body.unitType}::product_unit_type`);
      sizeChanged = true;
    }
    if (sizeChanged) sets.push(sql`bonus_value = null`);
    if (body.saleType !== undefined) sets.push(sql`sale_type = ${body.saleType}`);
    if (!sets.length) return this.get(id);
    sets.push(sql`updated_by = ${editorId}`, sql`updated_by_provider = null`, sql`updated_by_model = null`);
    try {
      const updated = await this.db.execute<{ id: string }>(sql`
        update silver_products set ${sql.join(sets, sql`, `)} where id = ${id} returning id`);
      if (![...updated].length) throw new NotFoundException('Silver row not found');
    } catch (error) {
      if (isUniqueViolation(error)) {
        throw new BadRequestException('Another listing of this chain already has that chain code');
      }
      throw error;
    }
    return this.get(id);
  }

  private async mustExist(table: 'brands' | 'categories', id: string, message: string) {
    const [row] = await this.db.execute(sql`select 1 from ${sql.identifier(table)} where id = ${id}`);
    if (!row) throw new BadRequestException(message);
  }

  /** a subcategory, or the department itself for an out-of-scope one
   *  (categorize.py's rule: those rows stop at their department) */
  private async checkCategory(categoryId: string) {
    const [c] = await this.db.execute<{ parent_id: string | null; name: string }>(
      sql`select parent_id, name from categories where id = ${categoryId}`,
    );
    if (!c) throw new BadRequestException('Category not found');
    if (!c.parent_id && !OUT_OF_SCOPE_MAIN_CATEGORY_NAMES.includes(c.name)) {
      throw new BadRequestException('Pick a subcategory: only out-of-scope departments take a department itself');
    }
  }
}
