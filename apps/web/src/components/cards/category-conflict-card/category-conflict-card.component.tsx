'use client';

import { useState } from 'react';

import { useResolveCategoryConflictMutation } from '@/api/queries/admin/admin.queries';

import { FormBanner } from '@/components/inputs/form-banner/form-banner.component';
import { ErrorHelpers } from '@/utils/helpers/error.helpers';

import { HINT_REASON_LABELS } from './category-conflict-card.constants';
import type { ICategoryConflictCardProps } from './category-conflict-card.types';

// One gold product whose chains file it under different subcategories:
// every listing with its current category, then one button per category
// they use (the models' pick marked). Picking one moves every listing and
// the gold product there; "none of these" opens the full tree.
export const CategoryConflictCard = ({ conflict, categories, onResolved }: ICategoryConflictCardProps) => {
  const resolveMutation = useResolveCategoryConflictMutation();

  const [picking, setPicking] = useState(false);

  const pathById = new Map(conflict.options.map((o) => [o.categoryId, o.path]));

  const resolve = (categoryId: string) =>
    resolveMutation.mutate(
      { goldProductId: conflict.goldProductId, body: { categoryId } },
      { onSuccess: () => onResolved(conflict.goldProductId) },
    );

  return (
    <div className="rounded-lg border border-ink-2/10 bg-surface p-4 text-sm">
      <div className="font-medium text-foreground">{conflict.goldName}</div>
      {conflict.reason ? (
        <p className="mt-1 text-xs text-amber">Left for you: {HINT_REASON_LABELS[conflict.reason]}.</p>
      ) : null}

      <ul className="mt-3 space-y-1 text-xs">
        {conflict.members.map((m) => (
          <li key={m.silverProductId} className="grid grid-cols-[4.5rem_1fr] gap-2 sm:grid-cols-[4.5rem_1fr_16rem]">
            <span className="font-mono uppercase text-slate">{m.chainSlug}</span>
            <span className="text-ink-2">{m.rawString}</span>
            <span className="col-start-2 text-slate sm:col-start-3">{pathById.get(m.categoryId)}</span>
          </li>
        ))}
      </ul>

      <div className="mt-3 flex flex-wrap items-center gap-2">
        {conflict.options.map((o) => {
          const suggested = o.categoryId === conflict.suggestedCategoryId;
          const second = o.categoryId === conflict.secondCategoryId;
          return (
            <button
              key={o.categoryId}
              type="button"
              onClick={() => resolve(o.categoryId)}
              disabled={resolveMutation.isPending}
              className={`rounded-md border px-2.5 py-1 text-xs transition-colors disabled:opacity-50 ${
                suggested
                  ? 'border-teal/40 bg-teal/10 text-teal hover:border-teal'
                  : 'border-ink-2/15 text-foreground hover:border-ink-2/40'
              }`}
            >
              {o.path} · {o.votes}
              {suggested ? ' · model pick' : second ? ' · other model' : ''}
            </button>
          );
        })}
        {picking ? (
          <select
            value=""
            onChange={(e) => e.target.value && resolve(e.target.value)}
            disabled={resolveMutation.isPending}
            className="max-w-64 rounded-md border border-ink-2/15 bg-surface px-1 py-0.5 text-xs text-foreground"
            aria-label="Pick another category"
            autoFocus
          >
            <option value="">{resolveMutation.isPending ? 'Moving…' : 'Pick a category…'}</option>
            {categories.map((dept) => (
              <optgroup key={dept.id} label={dept.name}>
                {dept.subcategories.map((sub) => (
                  <option key={sub.id} value={sub.id}>
                    {sub.name}
                  </option>
                ))}
              </optgroup>
            ))}
          </select>
        ) : (
          <button type="button" onClick={() => setPicking(true)} className="text-xs text-slate underline hover:text-foreground">
            none of these
          </button>
        )}
      </div>

      {resolveMutation.error ? (
        <div className="mt-3">
          <FormBanner tone="error">
            {ErrorHelpers.getApiErrorMessage(resolveMutation.error, 'Something went wrong — try again.')}
          </FormBanner>
        </div>
      ) : null}
    </div>
  );
};
