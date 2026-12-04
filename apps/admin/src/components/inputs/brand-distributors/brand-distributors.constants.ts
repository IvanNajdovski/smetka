import { DISTRIBUTOR_COUNTRIES } from '@smetka/shared-types';

export const COUNTRY_OPTIONS = DISTRIBUTOR_COUNTRIES.map((c) => ({ value: c, label: c }));

export const INPUT_CLASS =
  'w-full min-w-0 rounded-lg border border-line bg-background px-2 py-1 text-xs text-foreground outline-none transition-colors placeholder:text-slate/60 focus:border-teal focus:ring-2 focus:ring-teal/20';
