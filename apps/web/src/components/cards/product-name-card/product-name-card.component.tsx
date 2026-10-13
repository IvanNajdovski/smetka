'use client';

import { useState } from 'react';

import { useResolveProductNameMutation } from '@/api/queries/admin/admin.queries';

import { ActionButton } from '@/components/buttons/action-button/action-button.component';
import { BaseInput } from '@/components/inputs/base-input/base-input.component';
import { FormBanner } from '@/components/inputs/form-banner/form-banner.component';
import { ErrorHelpers } from '@/utils/helpers/error.helpers';

import { judgeSuggestion } from './product-name-card.helpers';
import type { IProductNameCardProps } from './product-name-card.types';

// One silver row whose Macedonian name add_product_words.py flagged after
// inserting words from the raw listing: the listing, the name, why it was
// flagged (and the judge model's verdict). Keep it, take the model's name,
// or type a better one.
export const ProductNameCard = ({ item, onResolved }: IProductNameCardProps) => {
  const resolveMutation = useResolveProductNameMutation();

  const [draft, setDraft] = useState(item.canonicalName);

  const suggestion = judgeSuggestion(item.review);
  const edited = draft.trim() !== '' && draft.trim() !== item.canonicalName;

  const resolve = (canonicalName?: string) =>
    resolveMutation.mutate(
      { silverProductId: item.id, body: canonicalName ? { canonicalName } : {} },
      { onSuccess: () => onResolved(item.id) },
    );

  return (
    <div className="rounded-lg border border-ink-2/10 bg-surface p-4 text-sm">
      <div className="text-foreground">
        <span className="mr-2 font-mono text-xs uppercase text-slate">{item.chainSlug}</span>
        {item.rawString}
      </div>
      <dl className="mt-2 grid grid-cols-[6rem_1fr] gap-x-3 gap-y-1 text-xs">
        <dt className="text-slate">Name</dt>
        <dd className="text-ink-2">{item.canonicalName}</dd>
        <dt className="text-slate">Why</dt>
        <dd className="text-amber">{item.review}</dd>
        <dt className="text-slate">Gold</dt>
        <dd className="text-ink-2">{item.goldProductName ?? <span className="italic">not matched yet</span>}</dd>
      </dl>

      <div className="mt-3">
        <BaseInput value={draft} onChange={(e) => setDraft(e.target.value)} aria-label="Name" />
      </div>

      {resolveMutation.error ? (
        <div className="mt-3">
          <FormBanner tone="error">
            {ErrorHelpers.getApiErrorMessage(resolveMutation.error, 'Something went wrong — try again.')}
          </FormBanner>
        </div>
      ) : null}

      <div className="mt-3 flex flex-wrap gap-3">
        {edited ? (
          <ActionButton variant="approve" onClick={() => resolve(draft.trim())} loading={resolveMutation.isPending}>
            Save my name
          </ActionButton>
        ) : (
          <ActionButton variant="approve" onClick={() => resolve()} loading={resolveMutation.isPending}>
            Name is fine
          </ActionButton>
        )}
        {suggestion && suggestion !== item.canonicalName ? (
          <ActionButton variant="neutral" onClick={() => resolve(suggestion)} loading={resolveMutation.isPending}>
            Use “{suggestion}”
          </ActionButton>
        ) : null}
      </div>
    </div>
  );
};
