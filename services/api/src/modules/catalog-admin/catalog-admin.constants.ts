import { sql, type SQL } from 'drizzle-orm';
import { BrandAdminFilterEnum, ManufacturerAdminFilterEnum } from '@smetka/shared-types';

import type { TMissingImageDepartment } from '@smetka/validation';

import { nameSearch } from '../../common/search/admin-search.helpers.js';

export type { TMissingImageDepartment };

/** To review > No photo: the departments (root categories' English names)
 *  whose goods are mostly sold loose, so a photo has to be found by hand */
export const MISSING_IMAGE_DEPARTMENTS: Record<TMissingImageDepartment, string> = {
  meat: 'Meat',
  produce: 'Fruit & Vegetables',
  fish: 'Fish & Seafood',
};

/** Brands page quick filters, on the unaliased `brands` table */
export const BRAND_FILTER_SQL: Record<BrandAdminFilterEnum, string> = {
  [BrandAdminFilterEnum.NoWebsite]: 'brands.website_url is null',
  [BrandAdminFilterEnum.NoLogo]: 'brands.logo_url is null',
  [BrandAdminFilterEnum.NoImage]: 'brands.image_url is null',
  [BrandAdminFilterEnum.LogoPending]: 'brands.logo_source_url is not null',
  [BrandAdminFilterEnum.CheckRelated]: 'brands.check_related_products',
  [BrandAdminFilterEnum.NoManufacturer]: 'brands.manufacturer_id is null',
  [BrandAdminFilterEnum.NoEnglish]: "coalesce(brands.canonical_name_en, '') = ''",
  [BrandAdminFilterEnum.Unreleased]: "not exists (select 1 from gold_products g where g.status = 'released' and g.brand_id = brands.id)",
};

/** Manufacturers page quick filters, on the unaliased `manufacturers` table */
export const MANUFACTURER_FILTER_SQL: Record<ManufacturerAdminFilterEnum, string> = {
  [ManufacturerAdminFilterEnum.NoWebsite]: 'manufacturers.website_url is null',
  [ManufacturerAdminFilterEnum.NoLogo]: 'manufacturers.logo_url is null',
  [ManufacturerAdminFilterEnum.NoEnglish]: "coalesce(manufacturers.name_en, '') = ''",
  [ManufacturerAdminFilterEnum.NoBrands]: 'not exists (select 1 from brands b where b.manufacturer_id = manufacturers.id)',
  [ManufacturerAdminFilterEnum.Unreleased]:
    "not exists (select 1 from brands b join gold_products g on g.brand_id = b.id and g.status = 'released' where b.manufacturer_id = manufacturers.id)",
};

/** a brand by any of its names: Macedonian, English, the listings'
 *  spellings it was matched from (aliases), any translation */
export const brandSearch = (term?: string): SQL | undefined =>
  nameSearch(term, [
    (p) => sql`brands.canonical_name ilike ${p}`,
    (p) => sql`brands.canonical_name_en ilike ${p}`,
    (p) => sql`exists (select 1 from brand_aliases a where a.brand_id = brands.id and a.raw_text ilike ${p})`,
    (p) => sql`exists (select 1 from brand_translations t where t.brand_id = brands.id and t.name ilike ${p})`,
  ]);

export const manufacturerSearch = (term?: string): SQL | undefined =>
  nameSearch(term, [
    (p) => sql`manufacturers.name ilike ${p}`,
    (p) => sql`manufacturers.name_en ilike ${p}`,
    (p) => sql`exists (select 1 from manufacturer_translations t where t.manufacturer_id = manufacturers.id and t.name ilike ${p})`,
  ]);

// a gold image (alias `i`) the public site can't show: a local `/uploads/...`
// path that never reached R2, from an upload through an API without the
// CLOUDFLARE_R2_* settings (To review > Broken photo)
export const BROKEN_IMAGE_URL: SQL = sql`i.url like '/uploads/%'`;
