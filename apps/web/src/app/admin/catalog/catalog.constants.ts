// a multiple of 3, so full pages fill the 3-column grid
export const CATALOG_PAGE_SIZE = 30;

// the chain-count filter chips: "10+" is min 10, the rest exactly that many
export const CHAIN_FILTERS: { label: string; minChains: number; maxChains?: number }[] = [
  { label: '10+ chains', minChains: 10 },
  ...[9, 8, 7, 6, 5, 4, 3, 2, 1].map((n) => ({ label: String(n), minChains: n, maxChains: n })),
];
