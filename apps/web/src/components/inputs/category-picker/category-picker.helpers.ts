import type { ICategoryTreeNode } from '@smetka/shared-types';

import type { IBaseComboboxOption } from '../base-combobox/base-combobox.types';

const fold = (text: string | undefined) => (text ?? '').toLocaleLowerCase();

// Every subcategory as "Department › Subcategory", kept when each word of
// the query appears in its Macedonian or English name or its department's
// ("сок", "juice", "пијалоци сок").
export const filterCategoryOptions = (categories: ICategoryTreeNode[], query: string): IBaseComboboxOption[] => {
  const words = fold(query).split(/\s+/).filter(Boolean);
  return categories.flatMap((dept) =>
    dept.subcategories
      .filter((sub) => {
        const haystack = [sub.name, sub.nameEn, dept.name, dept.nameEn].map(fold).join(' ');
        return words.every((word) => haystack.includes(word));
      })
      .map((sub) => ({ value: sub.id, label: `${dept.name} › ${sub.name}` })),
  );
};
