export type TQueueTab = 'categories' | 'names' | 'englishNames' | 'brands';

export const QUEUE_TABS: { tab: TQueueTab; label: string; hint: string }[] = [
  {
    tab: 'categories',
    label: 'Categories',
    hint: 'Gold products whose chains file them under different subcategories. The ones the models couldn’t settle come first. Your pick moves every listing.',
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
