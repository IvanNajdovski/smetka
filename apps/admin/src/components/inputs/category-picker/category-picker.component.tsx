'use client';

import { useMemo, useState } from 'react';

import { BaseCombobox } from '../base-combobox/base-combobox.component';
import { filterCategoryOptions } from './category-picker.helpers';
import type { ICategoryPickerProps } from './category-picker.types';

// Searchable subcategory picker for the review cards: type part of a
// Macedonian or English name (subcategory or department) and pick; the pick
// is reported straight away, there's no separate confirm.
export const CategoryPicker = ({ categories, onPick, disabled, placeholder, autoFocus }: ICategoryPickerProps) => {
  const [query, setQuery] = useState('');

  const options = useMemo(() => filterCategoryOptions(categories, query), [categories, query]);

  return (
    <BaseCombobox
      options={options}
      value=""
      onChange={(categoryId) => categoryId && onPick(categoryId)}
      query={query}
      onQueryChange={setQuery}
      disabled={disabled}
      placeholder={placeholder ?? 'Search categories…'}
      emptyText="No matching category"
      autoFocus={autoFocus}
    />
  );
};
