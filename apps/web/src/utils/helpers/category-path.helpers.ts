import type { ILandingDepartmentRef } from '@smetka/shared-types';

// a category's URL slug: its English name, lowercased and dashed
// ("Edam, gouda & hard cheeses" → "edam-gouda-and-hard-cheeses"). English
// names are unique among the departments and within each department, so the
// slug finds the category without an id in the URL
export const categorySlug = (category: Pick<ILandingDepartmentRef, 'id' | 'nameEn'>): string =>
  (category.nameEn ?? '')
    .toLowerCase()
    .normalize('NFKD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/&/g, ' and ')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '') || category.id;

// /products for everything, /categories/<department>[/<subcategory>] for one
export const categoryPath = (department?: Pick<ILandingDepartmentRef, 'id' | 'nameEn'>, subcategory?: Pick<ILandingDepartmentRef, 'id' | 'nameEn'>): string =>
  department ? `/categories/${categorySlug(department)}${subcategory ? `/${categorySlug(subcategory)}` : ''}` : '/products';

// the department and subcategory slugs of a (locale-free) pathname
export const parseCategoryPath = (pathname: string): { departmentSlug?: string; subcategorySlug?: string } => {
  const match = /^\/categories\/([^/]+)(?:\/([^/]+))?\/?$/.exec(pathname);
  return match ? { departmentSlug: match[1], subcategorySlug: match[2] } : {};
};
