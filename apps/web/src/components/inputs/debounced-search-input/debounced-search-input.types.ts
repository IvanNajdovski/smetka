import type { ISearchInputProps } from '@/components/inputs/search-input/search-input.types';

export interface IDebouncedSearchInputProps extends Omit<ISearchInputProps, 'value' | 'onChange'> {
  /** gets the trimmed text once typing pauses for `delayMs` */
  onSearch: (value: string) => void;
  delayMs: number;
  /** the text it starts with (a search from the address); change `key` to reset */
  initialValue?: string;
}
