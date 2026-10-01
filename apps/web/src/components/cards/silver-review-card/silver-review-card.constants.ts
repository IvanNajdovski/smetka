import type { TSetSaleTypeInput } from '@smetka/validation';

export const SALE_TYPE_OPTIONS: { value: TSetSaleTypeInput['saleType']; label: string; hint: string }[] = [
  { value: 'raw_bulk', label: 'Raw · bulk', hint: 'sold loose by weight, no fixed package' },
  { value: 'prepared', label: 'Prepared', hint: 'cooked / ready-to-eat / heavily processed' },
  { value: 'packaged', label: 'Packaged', hint: 'fixed-size retail package' },
];
