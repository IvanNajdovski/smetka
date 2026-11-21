export type TQueueTab = 'listings' | 'heldGold' | 'images' | 'categories' | 'sizes' | 'names' | 'englishNames' | 'brands';

export const QUEUE_TABS: { tab: TQueueTab; label: string; hint: string }[] = [
  {
    tab: 'listings',
    label: 'Listings',
    hint: 'Listings that joined a gold product and aren’t shown in the app yet. The daily checks compare each with its raw text and the gold product; flagged ones come first. Approve shows it; Split moves it to a gold product of its own, which never merges back.',
  },
  {
    tab: 'heldGold',
    label: 'Held gold',
    hint: 'New gold products not released yet, closest to release first. Fix the reasons (an image, names, a listing on the Listings tab) and the next daily run releases them.',
  },
  {
    tab: 'images',
    label: 'Images',
    hint: 'Images a search found that nobody has confirmed yet, most widely sold products first. They stay on this machine until you accept one: it then becomes a product image (and goes to R2). Click a picture to see it full size. Only accept the exact product: same variant, size and pack design, no watermarks.',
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
    tab: 'brands',
    label: 'Brands',
    hint: 'Listings with no brand decided (in-scope departments only). A random sample of 30; pick the brand or mark it unbranded.',
  },
];

export const QUEUE_PAGE_SIZE = 20;
