'use client';

import { useLocale, useTranslations } from 'next-intl';
import { PhotoIcon } from '@heroicons/react/24/outline';

import { useLocalName } from '@/hooks/use-local-name/use-local-name.hook';
import { resolveThumbUrl } from '@/utils/helpers/asset-url.helpers';

import type { IShopProductPickerProps } from './shop-product-picker.types';

// Shop now's first step: the saved products by department, each with a
// checkbox, photo and name; a department's own checkbox ticks or unticks
// all of it. Products without a category come last, under "Other".
export const ShopProductPicker = ({ products, excluded, onToggle, onToggleGroup }: IShopProductPickerProps) => {
  const t = useTranslations('ShopPlan');
  const locale = useLocale();
  const localName = useLocalName();

  const groups = new Map<string, { label: string; items: typeof products }>();
  for (const p of products) {
    const key = p.department?.id ?? 'other';
    const label = p.department
      ? localName({ mk: p.department.name, en: p.department.nameEn, sq: p.department.nameSq })
      : t('otherDepartment');
    const group = groups.get(key) ?? { label, items: [] };
    group.items.push(p);
    groups.set(key, group);
  }

  return (
    <div className="flex flex-col gap-4">
      {[...groups.entries()]
        // departments alphabetical in the page's language, "Other" last; products too
        .sort(([ka, a], [kb, b]) => (ka === 'other' ? 1 : kb === 'other' ? -1 : a.label.localeCompare(b.label, locale)))
        .map(([key, group]) => {
        const ids = group.items.map((p) => p.goldProductId);
        const ticked = ids.filter((id) => !excluded.includes(id)).length;
        return (
          <section key={key} aria-labelledby={`shop-dept-${key}`}>
            <label className="flex cursor-pointer items-center gap-3 border-b border-line pb-2">
              <input
                type="checkbox"
                checked={ticked === ids.length}
                ref={(el) => {
                  if (el) el.indeterminate = ticked > 0 && ticked < ids.length;
                }}
                onChange={() => onToggleGroup(ids, ticked < ids.length)}
                className="size-4 accent-teal"
              />
              <span id={`shop-dept-${key}`} className="flex-1 text-sm font-semibold text-foreground">
                {group.label}
              </span>
              <span className="text-xs tabular-nums text-slate">
                {ticked} / {ids.length}
              </span>
            </label>
            <ul className="mt-1 flex flex-col">
              {[...group.items]
                .sort((a, b) => localName({ mk: a.name, en: a.nameEn }).localeCompare(localName({ mk: b.name, en: b.nameEn }), locale))
                .map((p) => (
                <li key={p.goldProductId}>
                  <label className="flex cursor-pointer items-center gap-3 rounded-control px-1 py-1.5 hover:bg-background">
                    <input
                      type="checkbox"
                      checked={!excluded.includes(p.goldProductId)}
                      onChange={() => onToggle(p.goldProductId)}
                      className="size-4 shrink-0 accent-teal"
                    />
                    <span className="size-11 shrink-0 overflow-hidden rounded-control bg-photo">
                      {p.imageUrl ? (
                        // eslint-disable-next-line @next/next/no-img-element
                        <img src={resolveThumbUrl(p.imageUrl)} alt="" className="size-full object-contain mix-blend-multiply" />
                      ) : (
                        <PhotoIcon aria-hidden className="m-auto size-full p-2.5 text-slate" />
                      )}
                    </span>
                    <span className="line-clamp-2 min-w-0 flex-1 text-sm text-foreground">
                      {localName({ mk: p.name, en: p.nameEn })}
                    </span>
                  </label>
                </li>
              ))}
            </ul>
          </section>
        );
      })}
    </div>
  );
};
