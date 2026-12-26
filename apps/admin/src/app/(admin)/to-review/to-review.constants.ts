import { StoreHoursReasonEnum } from '@smetka/shared-types';
import type { TMissingImageDepartment } from '@smetka/validation';
import { AUDIT_KIND_LABELS } from '@/components/cards/audit-finding-card/audit-finding-card.constants';

export type TQueueTab = 'listings' | 'duplicates' | 'audit' | 'heldGold' | 'images' | 'missingImages' | 'brokenImages' | 'copyrightImages' | 'imageChecks' | 'categories' | 'sizes' | 'names' | 'englishNames' | 'brands' | 'brandDoubts' | 'brandImages' | 'storeHours' | 'taxNumbers';

/** a Data section's list, filtered to what isn't on the site yet */
export type TNewTab = 'newBrands' | 'newManufacturers' | 'newChains';

export type TReviewTab = TQueueTab | TNewTab;

export const NEW_TABS: { tab: TNewTab; label: string; hint: string }[] = [
  {
    tab: 'newBrands',
    label: 'New brands',
    hint: 'Brands on no released gold product yet: new ones the pipeline made, often junk or a duplicate. Fix the name, add the maker and logo, or merge it into the brand it repeats.',
  },
  {
    tab: 'newManufacturers',
    label: 'New manufacturers',
    hint: 'Makers none of whose brands is on a released gold product yet. Check the name and website, or link their brands.',
  },
  {
    tab: 'newChains',
    label: 'New chains',
    hint: 'Chains with no released product yet (a new chain held from gold until its silver is checked).',
  },
];

/** the page's tabs, grouped by what they review */
export const REVIEW_GROUPS: { label: string; tabs: TReviewTab[] }[] = [
  { label: 'Gold', tabs: ['duplicates', 'audit', 'heldGold', 'images', 'missingImages', 'brokenImages', 'copyrightImages', 'imageChecks', 'categories', 'sizes'] },
  { label: 'Silver', tabs: ['listings', 'names', 'englishNames', 'brands', 'brandDoubts'] },
  { label: 'Brands', tabs: ['brandImages', 'newBrands'] },
  { label: 'Manufacturers', tabs: ['newManufacturers'] },
  { label: 'Chains', tabs: ['newChains', 'storeHours', 'taxNumbers'] },
];

export const QUEUE_TABS: { tab: TQueueTab; label: string; hint: string }[] = [
  {
    tab: 'storeHours',
    label: 'Store hours',
    hint: 'Opening hours per store: the chain’s own (its site or store list) beside Google’s, days they disagree on in amber. Fill in or fix the week (use Google Maps ↗ to check) and Save: your hours win on the site. Empty day = unknown. Chips: disagreeing, only one source, nothing yet, and the ones you already entered (to edit). Chain hours come from store_hours.py, run per chain.',
  },
  {
    tab: 'taxNumbers',
    label: 'Tax numbers',
    hint: 'Tax numbers read on receipts from chains whose number we don’t have; the printed shop name gave the chain. Approve when the printed name is that chain’s company, best after two cash registers and with matching items: receipts then find the chain by the number. A wrong one would mislabel everyone’s receipts. Reject and it never comes back.',
  },
  {
    tab: 'listings',
    label: 'Listings',
    hint: 'Gold products with listings that aren’t shown in the app yet, one card per product. The daily checks compare each listing with its raw text and the product; flagged ones come first. Approve shows a listing; Split moves it to a gold product of its own, which never merges back.',
  },
  {
    tab: 'duplicates',
    label: 'Duplicates',
    hint: 'Groups of gold products we are confident are one product: same brand, size and numbers, no chain in common, every two names alike. Surest first. Untick any that differ, pick the one to keep, and Merge moves the others’ listings, photos and barcodes into it. Not the same records the group so it never comes back.',
  },
  {
    tab: 'audit',
    label: 'Audit',
    hint: 'What the nightly audit thinks may be wrong: a listing that doesn’t belong (price far off, words or sizes that disagree, another brand named) or two products that may be one. Highest score or newest first (the score select goes lower); the listings it points at are in amber. Looks right records that you checked it, so it never comes back. A wrong listing: open the product, Split it off, then press Fixed. A duplicate pair merges here.',
  },
  {
    tab: 'heldGold',
    label: 'Held gold',
    hint: 'New gold products not released yet, closest to release first. Pick a reason to work through one kind at a time; the name opens the product to fix it (an image, a size, names), and the next daily run releases it.',
  },
  {
    tab: 'images',
    label: 'Images',
    hint: 'Images a search found that nobody has confirmed yet, most widely sold products first. They stay on this machine until you accept one: it then becomes a product image (and goes to R2). Click a picture to see it full size. Only accept the exact product: same variant, size and pack design, no watermarks.',
  },
  {
    tab: 'missingImages',
    label: 'No photo',
    hint: 'Meat, fruit & vegetables and fish with no image yet, most widely sold first. "Loose only" keeps the unbranded ones (counter meat, produce, fresh fish); turn it off to see packaged products too. Upload one or more photos per product; a card stays until you refresh, so you can add several.',
  },
  {
    tab: 'imageChecks',
    label: 'Photo checks',
    hint: 'A listing left a gold product (a split, unlink or move) and this photo may be that listing’s: it was found for it, or added while it was there with another brand. Keep it if it shows the product it is on, Move it to the product the listing is on now, or Remove it.',
  },
  {
    tab: 'brokenImages',
    label: 'Broken photo',
    hint: 'Products with a photo the site can’t show: its file stayed on the computer that uploaded it and never reached R2 (an upload through an admin whose API had no R2 settings). The broken image shows as empty. Upload a new photo, then Remove the broken one; a card stays until you refresh.',
  },
  {
    tab: 'copyrightImages',
    label: 'Copyright',
    hint: 'Product images staged for replacing: unknown or doubtful source (another shop’s photos), a watermark, another shop’s logo. Replace uploads a new photo in the same place and deletes the old one; type its source page first. Remove deletes it with no replacement. If the image is fine after all, type where it came from and keep it.',
  },
  {
    tab: 'categories',
    label: 'Categories',
    hint: 'Gold products whose chains file them under different subcategories. The ones the models couldn’t settle come first. Your pick moves every listing.',
  },
  {
    tab: 'sizes',
    label: 'Sizes',
    hint: 'Gold products whose name states a different size than the one stored. Each reading shows its price per kg / l / piece next to the category’s typical one; a suggested reading (the only plausible one) starts picked. Picking a reading fixes the size in the name too.',
  },
  {
    tab: 'names',
    label: 'Names',
    hint: 'Names that got product words from the raw listing and look doubtful: a brand word, a repeat, a noun still missing. Products in gold and the ones the judge model called worse come first.',
  },
  {
    tab: 'englishNames',
    label: 'English names',
    hint: 'Names the translation pass wasn’t sure of, or where a second model disagreed. Products in gold come first.',
  },
  {
    tab: 'brandDoubts',
    label: 'Brand doubts',
    hint: 'Listings whose brand looks wrong: outside the brand’s usual department, and the raw text never names it. Grouped by brand. Change the brand, mark it unbranded, or press OK if the brand is right; any of these settles it.',
  },
  {
    tab: 'brands',
    label: 'No brand',
    hint: 'Listings with no brand decided (in-scope departments only), in a fixed shuffled order. Pick the brand or mark it unbranded.',
  },
  {
    tab: 'brandImages',
    label: 'Brand images',
    hint: 'Logos and brand images a search found but wasn’t sure of, brands on most products first. Accepting one replaces the brand’s current logo or image (and goes to R2); rejecting deletes the file. Only accept the brand’s own current logo: not an old one, a sub-brand’s or the maker’s. Upload (by the current logo or image) sets your own file instead and rejects the open suggestions of that kind.',
  },
];

export const QUEUE_PAGE_SIZE = 20;

/** To review > Audit: the lowest score shown ('' is the API's default, 4) */
export const AUDIT_SCORE_OPTIONS: { value: string; label: string }[] = [
  { value: '5', label: 'Score 5 or more' },
  { value: '', label: 'Score 4 or more' },
  { value: '3', label: 'Score 3 or more' },
  { value: '0', label: 'Every open finding' },
];

export const AUDIT_SORT_OPTIONS: { value: string; label: string }[] = [
  { value: '', label: 'Highest score first' },
  { value: 'newest', label: 'Newest first' },
];


/** To review > No photo: the department filter ("All" is the three together) */
export const MISSING_IMAGE_DEPARTMENT_PILLS: { label: string; department: TMissingImageDepartment | undefined }[] = [
  { label: 'All', department: undefined },
  { label: 'Meat', department: 'meat' },
  { label: 'Fruit & vegetables', department: 'produce' },
  { label: 'Fish', department: 'fish' },
];

/** the tabs with a search box and a chain select */
export const FILTERABLE_TABS: TQueueTab[] = ['listings', 'duplicates', 'audit', 'heldGold', 'names', 'englishNames', 'brands', 'brandDoubts', 'storeHours'];

/** reason chips: the flag reasons on Listings, the release blockers on Held gold
 *  (keys as release_gold.py writes them; labels from CHECK_BLOCKER_LABELS) */
export const BLOCKER_CHIPS: Partial<Record<TQueueTab, string[]>> = {
  listings: ['brand_not_in_raw', 'size_not_raw', 'size_differs', 'category_differs', 'brand_differs'],
  audit: Object.keys(AUDIT_KIND_LABELS),
  storeHours: Object.values(StoreHoursReasonEnum),
  heldGold: ['no_image', 'no_size', 'members_not_checked', 'no_name_en', 'no_name', 'no_category', 'brands_disagree'],
};

export const ALL_TABS: TReviewTab[] = [...QUEUE_TABS.map((t) => t.tab), ...NEW_TABS.map((t) => t.tab)];
