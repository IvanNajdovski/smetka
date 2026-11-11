import type { ICategorySelectProps } from './category-select.types';

// Plain native <select> for the main category, plus a checkbox multiselect
// for its subcategories — not a Base*/Form* headlessui primitive, apps/web
// has no select/combobox primitive yet (see .claude/rules/ui-components.md's
// Input primitives note) and this single cascading picker doesn't earn
// introducing one; revisit if a second select-driven UI shows up.
const selectClassName =
  'rounded-lg border border-line bg-surface px-3 py-2 text-sm text-foreground outline-none transition-colors placeholder:text-slate/60 focus:border-teal focus:ring-2 focus:ring-teal/20';

export const CategorySelect = ({ categories, value, onChange }: ICategorySelectProps) => {
  const selectedMain = categories.find(
    (c) => c.id === value.categoryId || c.subcategories.some((s) => s.id === value.categoryId),
  );

  const toggleSubcategory = (id: string) => {
    const next = value.subcategoryIds.includes(id)
      ? value.subcategoryIds.filter((s) => s !== id)
      : [...value.subcategoryIds, id];
    onChange({ categoryId: selectedMain?.id, subcategoryIds: next });
  };

  return (
    <div className="flex flex-wrap items-start gap-3">
      <select
        className={selectClassName}
        value={selectedMain?.id ?? ''}
        onChange={(e) => {
          const mainId = e.target.value || undefined;
          onChange({ categoryId: mainId, subcategoryIds: [] });
        }}
      >
        <option value="">All categories</option>
        {categories.map((c) => (
          <option key={c.id} value={c.id}>
            {c.name} ({c.productCount + c.subcategories.reduce((sum, s) => sum + s.productCount, 0)})
          </option>
        ))}
      </select>

      {selectedMain && selectedMain.subcategories.length > 0 ? (
        <div className="rounded-lg border border-line bg-surface p-2">
          <div className="mb-1 flex items-center justify-between gap-4 text-xs text-slate">
            <span>Subcategories ({value.subcategoryIds.length || 'all'})</span>
            {value.subcategoryIds.length > 0 ? (
              <button
                type="button"
                onClick={() => onChange({ categoryId: selectedMain.id, subcategoryIds: [] })}
                className="text-teal hover:underline"
              >
                Clear
              </button>
            ) : null}
          </div>
          <div className="max-h-40 space-y-1 overflow-y-auto">
            {selectedMain.subcategories.map((s) => (
              <label key={s.id} className="flex items-center gap-1.5 text-xs text-foreground">
                <input
                  type="checkbox"
                  checked={value.subcategoryIds.includes(s.id)}
                  onChange={() => toggleSubcategory(s.id)}
                />
                {s.name} ({s.productCount})
              </label>
            ))}
          </div>
        </div>
      ) : null}
    </div>
  );
};
