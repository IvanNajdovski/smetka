import { Inject, Injectable, NotFoundException } from '@nestjs/common';

import { sql } from 'drizzle-orm';
import type { SQL } from 'drizzle-orm';

import { AUDIT_LIKELY_SCORE } from '@smetka/shared-types';
import type { GoldAuditKindEnum, IAdminPage, IGoldAuditFinding } from '@smetka/shared-types';
import type { TAuditFindingsQuery, TResolveAuditFindingInput } from '@smetka/validation';
import { pageTotal } from '../../common/utils/page.utils.js';
import { CatalogAdminService } from '../catalog-admin/catalog-admin.service.js';
import { OPEN_WARNING_SQL } from '../gold-admin/gold-admin.constants.js';
import { goldSearch } from '../gold-admin/gold-admin.service.js';
import type { TDrizzleDB } from '../database/drizzle.provider.js';

/** the queue's default floor and its count's: below it, findings are mostly noise
 *  (a small price gap, generic products); the tab's score select goes lower */
export const AUDIT_MIN_SCORE = AUDIT_LIKELY_SCORE;

/** a finding still about something: a product left, or a line_split (two brands) */
export const LIVE_FINDING = sql`(coalesce(f.gold_product_id, f.other_gold_product_id) is not null or f.kind = 'line_split')`;

type TFindingRow = {
  id: string;
  kind: GoldAuditKindEnum;
  score: number;
  first_seen_day: string;
  last_seen_day: string;
  evidence: Record<string, unknown>;
  gold_product_id: string | null;
  other_gold_product_id: string | null;
  total_count: number;
};

@Injectable()
export class GoldAuditService {
  constructor(
    @Inject('DRIZZLE_DB') private readonly db: TDrizzleDB,
    private readonly catalogAdminService: CatalogAdminService,
  ) {}

  /** To review -> Audit: open findings from services/ingest/audit_gold_findings.py,
   *  highest score or newest first, paged in SQL. `product` keeps one gold
   *  product's, as its row's tags count them. `search` matches either product's
   *  names, brand, listings or barcode; `chain` keeps findings with a listing
   *  at that chain; `blocker` is the finding kind. filterCounts counts each
   *  kind under the same search and chain. */
  async list(q: TAuditFindingsQuery): Promise<IAdminPage<IGoldAuditFinding, string>> {
    const where = this.where(q);
    const rows = [
      ...(await this.db.execute<TFindingRow>(sql`
        select f.id, f.kind, f.score, f.first_seen_day::text, f.last_seen_day::text, f.evidence,
          f.gold_product_id, f.other_gold_product_id, count(*) over () as total_count
        from gold_audit_findings f
        where ${where} ${q.blocker ? sql`and f.kind = ${q.blocker}` : sql``}
        order by ${q.sort === 'newest' ? sql`f.created_at desc, f.score desc` : sql`f.score desc`}, f.id
        limit ${q.limit} offset ${q.offset}
      `)),
    ];
    const counts = await this.db.execute<{ kind: string; n: number }>(sql`
      select f.kind, count(*)::int n from gold_audit_findings f where ${where} group by f.kind
    `);
    const filterCounts = Object.fromEntries([...counts].map((r) => [r.kind, Number(r.n)]));
    const total = await pageTotal(rows, q.offset, () => this.list({ ...q, offset: 0, limit: 1 }));

    const ids = rows.flatMap((r) => [r.gold_product_id, r.other_gold_product_id]).filter((id): id is string => !!id);
    const hydrated = ids.length ? await this.catalogAdminService.hydrateGoldProducts([...new Set(ids)]) : new Map();
    const items = rows.map((r) => ({
      id: r.id,
      kind: r.kind,
      score: Number(r.score),
      firstSeenDay: r.first_seen_day,
      lastSeenDay: r.last_seen_day,
      evidence: r.evidence,
      product: (r.gold_product_id && hydrated.get(r.gold_product_id)) || null,
      other: (r.other_gold_product_id && hydrated.get(r.other_gold_product_id)) || null,
    }));
    return { items, total, filterCounts };
  }

  async resolve(id: string, body: TResolveAuditFindingInput, reviewerId: string) {
    const rows = await this.db.execute<{ id: string; status: string }>(sql`
      update gold_audit_findings set status = ${body.status}, resolved_at = now(), resolved_by = ${reviewerId}
      where id = ${id} and status = 'open'
      returning id, status
    `);
    const [row] = [...rows];
    if (!row) throw new NotFoundException('No open finding with that id');
    return row;
  }

  /** open, scored at least minScore, with a product left (a line_split is
   *  about two brands and may have none); search and chain look at both
   *  products, and search at a line_split's two brand names too */
  private where(q: TAuditFindingsQuery): SQL {
    const search = goldSearch(q.search);
    const like = `%${q.search ?? ''}%`;
    return sql`f.status = 'open' and f.score >= ${q.minScore ?? AUDIT_MIN_SCORE}
      and ${LIVE_FINDING}
      ${q.product ? sql`and ${q.product}::uuid in (f.gold_product_id, f.other_gold_product_id) and ${sql.raw(OPEN_WARNING_SQL)}` : sql``}
      ${search ? sql`and (exists (select 1 from gold_products g left join brands b on b.id = g.brand_id
          where g.id in (f.gold_product_id, f.other_gold_product_id) and ${search})
        or (f.kind = 'line_split' and (f.evidence->'a'->>'name' ilike ${like} or f.evidence->'b'->>'name' ilike ${like})))` : sql``}
      ${q.chain ? sql`and exists (select 1 from silver_products_gold_product l
          join silver_products s on s.id = l.silver_product_id join chains ch on ch.id = s.chain_id
          where l.gold_product_id in (f.gold_product_id, f.other_gold_product_id) and ch.slug = ${q.chain})` : sql``}`;
  }
}
