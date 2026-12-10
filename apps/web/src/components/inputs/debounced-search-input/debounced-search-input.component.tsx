'use client';

import { useEffect, useState } from 'react';

import { useDebounce } from '@/hooks/use-debounce/use-debounce.hook';

import { SearchInput } from '@/components/inputs/search-input/search-input.component';

import type { IDebouncedSearchInputProps } from './debounced-search-input.types';

// a SearchInput that keeps what is being typed to itself and hands the
// parent only the trimmed text once typing pauses. A parent holding the raw
// text re-rendered its whole product grid or rows on every keystroke, which
// made typing lag on the products page
export const DebouncedSearchInput = ({ onSearch, delayMs, initialValue = '', ...rest }: IDebouncedSearchInputProps) => {
  const [text, setText] = useState(initialValue);
  const debounced = useDebounce(text.trim(), delayMs);

  useEffect(() => {
    onSearch(debounced);
  }, [debounced, onSearch]);

  return <SearchInput value={text} onChange={setText} {...rest} />;
};
