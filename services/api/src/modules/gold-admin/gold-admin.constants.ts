import { GoldAdminFilterEnum } from '@smetka/shared-types';

/** image sources never to use (CLAUDE.md "Images"): any image of theirs is
 *  a conflict, whatever its source field says */
export const BLOCKED_IMAGE_HOSTS = ['domato.mk'];
/** chains' web-shop photos, kept while the chains are asked for permission */
export const PERMISSION_PENDING_HOSTS = ['kam.com.mk', 'ramstoredodoma.com.mk'];

const hostPattern = (hosts: string[]) => `'(^|[/.])(${hosts.map((h) => h.replace(/\./g, '\\.')).join('|')})(/|$)'`;
/** what makes one image a copyright conflict, of unknown source, or a
 *  chain's shop photo */
export const IMAGE_CONFLICT_SQL = `i.replace_reason is not null or i.url ~* ${hostPattern(BLOCKED_IMAGE_HOSTS)} or i.source_url ~* ${hostPattern(BLOCKED_IMAGE_HOSTS)}`;
const IMAGE_UNKNOWN_SQL = `i.source_url is null and i.source in ('search', 'review', 'generic', 'brand_site', 'chain_site', 'gs1')`;
const IMAGE_CHAIN_PHOTO_SQL = `i.url ~* ${hostPattern(PERMISSION_PENDING_HOSTS)} or i.source_url ~* ${hostPattern(PERMISSION_PENDING_HOSTS)}`;

/** the image flags per product, one pass over gold_product_images joined as
 *  `im` (an exists per product for each flag made the list slow) */
export const GOLD_IMAGE_FLAGS_JOIN = `
  left join (
    select i.gold_product_id, bool_or(${IMAGE_CONFLICT_SQL}) conflict, bool_or(${IMAGE_UNKNOWN_SQL}) unknown_source,
           bool_or(${IMAGE_CHAIN_PHOTO_SQL}) chain_photo
    from gold_product_images i group by 1) im on im.gold_product_id = g.id`;

/** an open finding that still says something about its product: a pair with
 *  one side merged away doesn't */
export const OPEN_WARNING_SQL = `f.status = 'open' and (f.kind not in ('same_name', 'near_duplicate')
  or (f.gold_product_id is not null and f.other_gold_product_id is not null))`;

/** each product's newest warning, joined as `w`: a pair counts for both */
export const GOLD_WARNINGS_JOIN = `
  left join (
    select p.id gold_product_id, max(f.created_at) newest
    from gold_audit_findings f cross join lateral (values (f.gold_product_id), (f.other_gold_product_id)) p(id)
    where ${OPEN_WARNING_SQL} and p.id is not null group by 1) w on w.gold_product_id = g.id`;

export const GOLD_FILTER_SQL: Record<GoldAdminFilterEnum, string> = {
  [GoldAdminFilterEnum.NoImage]: 'g.image_url is null',
  [GoldAdminFilterEnum.CopyrightConflict]: 'im.conflict',
  [GoldAdminFilterEnum.UnknownSource]: 'im.unknown_source',
  [GoldAdminFilterEnum.ChainPhoto]: 'im.chain_photo',
  [GoldAdminFilterEnum.Pending]: "g.status = 'pending'",
  [GoldAdminFilterEnum.NoEnglish]: "coalesce(g.canonical_name_en, '') = ''",
  [GoldAdminFilterEnum.NoBrand]: 'g.brand_id is null',
  [GoldAdminFilterEnum.NoCategory]: 'g.category_id is null',
  [GoldAdminFilterEnum.NoSize]: 'g.size_value is null',
  [GoldAdminFilterEnum.SingleListing]: 'm.listings = 1',
  [GoldAdminFilterEnum.ThreePlusChains]: 'm.chains >= 3',
  // counted in the service's per-product pass (an exists per product was slow)
  [GoldAdminFilterEnum.FlaggedMember]: 'm.flagged > 0',
  [GoldAdminFilterEnum.HasWarning]: 'w.newest is not null',
};

export const GOLD_FILTERS = Object.values(GoldAdminFilterEnum);
