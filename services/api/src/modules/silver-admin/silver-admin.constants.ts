import { SilverAdminFilterEnum } from '@smetka/shared-types';

/** each quick filter as a condition on silver row `s` (and its gold link) */
export const SILVER_FILTER_SQL: Record<SilverAdminFilterEnum, string> = {
  [SilverAdminFilterEnum.NoSize]: 's.size_value is null',
  [SilverAdminFilterEnum.NoEnglish]: "coalesce(s.canonical_name_en, '') = ''",
  [SilverAdminFilterEnum.NoBrand]: 's.brand_id is null',
  [SilverAdminFilterEnum.NoCategory]: 's.category_id is null',
  [SilverAdminFilterEnum.NameFlagged]: 's.canonical_name_review is not null',
  [SilverAdminFilterEnum.EnglishFlagged]: 's.canonical_name_en_review is not null',
  [SilverAdminFilterEnum.NotInGold]: 'l.gold_product_id is null',
  [SilverAdminFilterEnum.CheckFlagged]: "s.check_status = 'flagged'",
  [SilverAdminFilterEnum.Unreleased]: "s.check_status in ('pending', 'flagged')",
};

export const SILVER_FILTERS = Object.values(SilverAdminFilterEnum);
