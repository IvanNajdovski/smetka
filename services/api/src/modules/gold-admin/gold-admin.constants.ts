import { GoldAdminFilterEnum } from '@smetka/shared-types';

/** image sources never to use (CLAUDE.md "Images"): any image of theirs is
 *  a conflict, whatever its source field says */
export const BLOCKED_IMAGE_HOSTS = ['domato.mk'];
/** chains' web-shop photos, kept while the chains are asked for permission */
export const PERMISSION_PENDING_HOSTS = ['kam.com.mk', 'ramstoredodoma.com.mk'];

const hostPattern = (hosts: string[]) => `'(^|[/.])(${hosts.map((h) => h.replace(/\./g, '\\.')).join('|')})(/|$)'`;
const anyImage = (condition: string) =>
  `exists (select 1 from gold_product_images i where i.gold_product_id = g.id and (${condition}))`;
const members = (condition: string) =>
  `exists (select 1 from silver_products_gold_product l join silver_products s on s.id = l.silver_product_id
           where l.gold_product_id = g.id and (${condition}))`;

/** each quick filter as a condition on gold product `g`; the image ones
 *  read gold_product_images, the listing ones its silver members */
export const GOLD_FILTER_SQL: Record<GoldAdminFilterEnum, string> = {
  [GoldAdminFilterEnum.NoImage]: 'g.image_url is null',
  [GoldAdminFilterEnum.CopyrightConflict]: anyImage(
    `i.replace_reason is not null or i.url ~* ${hostPattern(BLOCKED_IMAGE_HOSTS)} or i.source_url ~* ${hostPattern(BLOCKED_IMAGE_HOSTS)}`,
  ),
  [GoldAdminFilterEnum.UnknownSource]: anyImage(`i.source_url is null and i.source in ('search', 'review', 'generic', 'brand_site', 'chain_site', 'gs1')`),
  [GoldAdminFilterEnum.ChainPhoto]: anyImage(
    `i.url ~* ${hostPattern(PERMISSION_PENDING_HOSTS)} or i.source_url ~* ${hostPattern(PERMISSION_PENDING_HOSTS)}`,
  ),
  [GoldAdminFilterEnum.Pending]: "g.status = 'pending'",
  [GoldAdminFilterEnum.NoEnglish]: "coalesce(g.canonical_name_en, '') = ''",
  [GoldAdminFilterEnum.NoBrand]: 'g.brand_id is null',
  [GoldAdminFilterEnum.NoCategory]: 'g.category_id is null',
  [GoldAdminFilterEnum.NoSize]: 'g.size_value is null',
  [GoldAdminFilterEnum.SingleListing]: 'm.listings = 1',
  [GoldAdminFilterEnum.ThreePlusChains]: 'm.chains >= 3',
  [GoldAdminFilterEnum.FlaggedMember]: members("s.check_status = 'flagged'"),
};

export const GOLD_FILTERS = Object.values(GoldAdminFilterEnum);
