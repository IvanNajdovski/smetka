import { Inject, Injectable, NotFoundException } from '@nestjs/common';

import { sql } from 'drizzle-orm';

import { ChainRequesterEnum, ReportStatusEnum, ReportTargetEnum } from '@smetka/shared-types';
import type { IReport, IReportPage } from '@smetka/shared-types';
import type {
  TCreateBrandReportInput,
  TCreateChainRequestInput,
  TCreateProductReportInput,
  TListReportsQueryInput,
} from '@smetka/validation';
import { nameSearch, whereAll } from '../../common/search/admin-search.helpers.js';
import type { TDrizzleDB } from '../database/drizzle.provider.js';
import { siteReports } from '../database/schema.js';

type TReportRow = {
  id: string;
  target: ReportTargetEnum;
  gold_product_id: string | null;
  brand_id: string | null;
  target_name: string;
  current_name: string | null;
  image_url: string | null;
  reasons: string[];
  message: string | null;
  town: string | null;
  requester: ChainRequesterEnum | null;
  contact: string | null;
  store_count: number | null;
  chain_id: string | null;
  chain_name: string | null;
  locale: string;
  status: ReportStatusEnum;
  created_at: Date | string;
  resolved_at: Date | string | null;
  total_count: number;
};

const iso = (value: Date | string | null): string | null =>
  value === null ? null : value instanceof Date ? value.toISOString() : new Date(value).toISOString();

@Injectable()
export class SiteReportsService {
  constructor(@Inject('DRIZZLE_DB') private readonly db: TDrizzleDB) {}

  /** a visitor's report on a released product; the chain must be one that lists it */
  async reportProduct(input: TCreateProductReportInput): Promise<{ id: string }> {
    const rows = await this.db.execute<{ name: string }>(
      sql`select canonical_name as name from gold_products where id = ${input.goldProductId} and status = 'released'`,
    );
    const product = [...rows][0];
    if (!product) throw new NotFoundException('product not found');
    let chainId: string | null = null;
    if (input.chainId) {
      const chain = await this.db.execute(sql`
        select 1 from silver_products_gold_product l join silver_products s on s.id = l.silver_product_id
        where l.gold_product_id = ${input.goldProductId} and s.chain_id = ${input.chainId} limit 1`);
      chainId = [...chain].length ? input.chainId : null;
    }
    const [row] = await this.db
      .insert(siteReports)
      .values({
        target: ReportTargetEnum.Product,
        goldProductId: input.goldProductId,
        targetName: product.name,
        reasons: [...new Set(input.reasons)],
        message: input.message || null,
        chainId,
        locale: input.locale ?? 'mk',
      })
      .returning({ id: siteReports.id });
    return { id: row.id };
  }

  /** a visitor's report on a brand page */
  async reportBrand(input: TCreateBrandReportInput): Promise<{ id: string }> {
    const rows = await this.db.execute<{ name: string }>(
      sql`select canonical_name as name from brands where id = ${input.brandId}`,
    );
    const brand = [...rows][0];
    if (!brand) throw new NotFoundException('brand not found');
    const [row] = await this.db
      .insert(siteReports)
      .values({
        target: ReportTargetEnum.Brand,
        brandId: input.brandId,
        targetName: brand.name,
        reasons: [...new Set(input.reasons)],
        message: input.message || null,
        locale: input.locale ?? 'mk',
      })
      .returning({ id: siteReports.id });
    return { id: row.id };
  }

  /** "Store missing? Request it": a shopper or the owner asking for a chain;
   *  only an owner's contact and store count are kept */
  async requestChain(input: TCreateChainRequestInput): Promise<{ id: string }> {
    const owner = input.requester === 'owner';
    const [row] = await this.db
      .insert(siteReports)
      .values({
        target: ReportTargetEnum.ChainRequest,
        targetName: input.name,
        reasons: [...new Set(input.kinds ?? [])],
        town: input.town || null,
        requester: owner ? ChainRequesterEnum.Owner : ChainRequesterEnum.Shopper,
        contact: owner ? input.contact || null : null,
        storeCount: owner ? (input.storeCount ?? null) : null,
        message: input.message || null,
        locale: input.locale ?? 'mk',
      })
      .returning({ id: siteReports.id });
    return { id: row.id };
  }

  /** the admin's Reports page: newest first, paged in SQL */
  async list(query: TListReportsQueryInput): Promise<IReportPage> {
    const target = query.target ?? ReportTargetEnum.Product;
    const status = query.status ?? ReportStatusEnum.Open;
    const limit = query.limit ?? 30;
    const offset = query.offset ?? 0;
    const search = nameSearch(query.search, [
      (p) => sql`r.target_name ilike ${p}`,
      (p) => sql`g.canonical_name ilike ${p}`,
      (p) => sql`g.canonical_name_en ilike ${p}`,
      (p) => sql`b.canonical_name ilike ${p}`,
      (p) => sql`b.canonical_name_en ilike ${p}`,
      (p) => sql`r.message ilike ${p}`,
      (p) => sql`r.town ilike ${p}`,
      (p) => sql`r.contact ilike ${p}`,
    ]);
    const base = [
      sql`r.target = ${target}`,
      sql`r.status = ${status}`,
      search,
      query.requester ? sql`r.requester = ${query.requester}` : undefined,
    ];
    const picked = (query.reason ?? '').split(',').map((r) => r.trim()).filter(Boolean);
    const where = whereAll([...base, picked.length ? sql`r.reasons && ${`{${picked.map((r) => r.replace(/[^a-z_]/g, '')).join(',')}}`}::text[]` : undefined]);
    const from = sql`from site_reports r
      left join gold_products g on g.id = r.gold_product_id
      left join brands b on b.id = coalesce(r.brand_id, g.brand_id)
      left join chains c on c.id = r.chain_id`;
    const rows = await this.db.execute<TReportRow>(sql`
      select r.id, r.target, r.gold_product_id, r.brand_id, r.target_name,
             case r.target when 'product' then g.canonical_name when 'brand' then b.canonical_name end as current_name,
             case r.target when 'product' then g.image_url when 'brand' then b.logo_url end as image_url,
             r.reasons, r.message, r.town, r.requester, r.contact, r.store_count, r.chain_id, c.name as chain_name, r.locale, r.status,
             r.created_at, r.resolved_at, count(*) over () as total_count
      ${from} ${where}
      order by r.created_at desc, r.id
      limit ${limit} offset ${offset}`);
    const list = [...rows];
    const [totals] = [
      ...(await this.db.execute<{ total: number; product: number; brand: number; chain_request: number }>(sql`
        select (select count(*)::int ${from} ${where}) as total,
               count(*) filter (where target = 'product')::int as product,
               count(*) filter (where target = 'brand')::int as brand,
               count(*) filter (where target = 'chain_request')::int as chain_request
        from site_reports where status = 'open'`)),
    ];
    const reasonRows = await this.db.execute<{ reason: string; n: number }>(sql`
      select x.reason, count(*)::int as n ${from} cross join lateral unnest(r.reasons) as x(reason)
      ${whereAll(base)} group by x.reason`);
    return {
      items: list.map((r) => this.toReport(r)),
      total: list.length ? Number(list[0].total_count) : (totals?.total ?? 0),
      open: {
        [ReportTargetEnum.Product]: totals?.product ?? 0,
        [ReportTargetEnum.Brand]: totals?.brand ?? 0,
        [ReportTargetEnum.ChainRequest]: totals?.chain_request ?? 0,
      },
      reasons: Object.fromEntries([...reasonRows].map((r) => [r.reason, Number(r.n)])),
    };
  }

  /** resolve, dismiss or reopen a report */
  async setStatus(id: string, status: ReportStatusEnum, userId: string): Promise<{ id: string; status: ReportStatusEnum }> {
    const open = status === ReportStatusEnum.Open;
    const rows = await this.db.execute<{ id: string }>(sql`
      update site_reports set status = ${status},
        resolved_at = ${open ? null : sql`now()`}, resolved_by = ${open ? null : userId}
      where id = ${id} returning id`);
    if (![...rows].length) throw new NotFoundException('report not found');
    return { id, status };
  }

  private toReport(r: TReportRow): IReport {
    return {
      id: r.id,
      target: r.target,
      goldProductId: r.gold_product_id,
      brandId: r.brand_id,
      targetName: r.target_name,
      currentName: r.current_name,
      imageUrl: r.image_url,
      reasons: r.reasons,
      message: r.message,
      town: r.town,
      requester: r.requester,
      contact: r.contact,
      storeCount: r.store_count,
      chainId: r.chain_id,
      chainName: r.chain_name,
      locale: r.locale,
      status: r.status,
      createdAt: iso(r.created_at) ?? '',
      resolvedAt: iso(r.resolved_at),
    };
  }
}
