// release_gold.py's reasons, as the Listings and Held gold tabs show them
export const CHECK_BLOCKER_LABELS: Record<string, string> = {
  brand_differs: 'brand differs from the gold product',
  brand_not_in_raw: 'raw text doesn’t name the brand',
  category_differs: 'category in another department',
  size_differs: 'size differs from the gold product',
  size_not_raw: 'size isn’t what the raw text says',
  no_name: 'no name',
  no_name_en: 'no English name',
  no_category: 'no category',
  category_not_in_members: 'no listing in its category',
  brands_disagree: 'listings carry different brands',
  no_size: 'no size',
  no_image: 'no image',
  members_not_checked: 'a listing waits for review',
  no_members: 'no listings',
};

/** how many of the product's live listings show before "Show all" */
export const OTHERS_PREVIEW = 4;
