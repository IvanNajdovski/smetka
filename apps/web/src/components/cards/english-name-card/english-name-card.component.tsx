'use client';

import { useState } from 'react';

import { useResolveEnglishNameMutation } from '@/api/queries/admin/admin.queries';

import { ActionButton } from '@/components/buttons/action-button/action-button.component';
import { BaseInput } from '@/components/inputs/base-input/base-input.component';
import { FormBanner } from '@/components/inputs/form-banner/form-banner.component';
import { ErrorHelpers } from '@/utils/helpers/error.helpers';

import { secondOpinionName } from './english-name-card.helpers';
import type { IEnglishNameCardProps } from './english-name-card.types';

// One silver row whose English name the translation pass flagged: the raw
// listing, the Macedonian name, the English one, why it was flagged, and the
// raw names of the other chains' listings in its gold product.
// Keep it, take the second model's name, or type a better one.
export const EnglishNameCard = ({ item, onResolved }: IEnglishNameCardProps) => {
  const resolveMutation = useResolveEnglishNameMutation();

  const [draft, setDraft] = useState(item.canonicalNameEn ?? '');

  const alternative = secondOpinionName(item.review);
  const edited = draft.trim() !== '' && draft.trim() !== (item.canonicalNameEn ?? '');

  const resolve = (canonicalNameEn?: string) =>
    resolveMutation.mutate(
      { silverProductId: item.id, body: canonicalNameEn ? { canonicalNameEn } : {} },
      { onSuccess: () => onResolved(item.id) },
    );

  return (
    <div className="rounded-lg border border-ink-2/10 bg-surface p-4 text-sm">
      <dl className="grid grid-cols-[6rem_1fr] gap-x-3 gap-y-1 text-xs">
        <dt className="text-slate">Raw</dt>
        <dd className="text-sm text-foreground">
          <span className="mr-2 font-mono text-xs uppercase text-slate">{item.chainSlug}</span>
          {item.rawString}
        </dd>
        <dt className="text-slate">Name</dt>
        <dd className="text-ink-2">{item.canonicalName}</dd>
        <dt className="text-slate">English</dt>
        <dd className="text-ink-2">
          {item.canonicalNameEn ?? <span className="italic text-amber">none</span>}
          {item.confidence !== undefined ? <span className="ml-2 text-slate">({item.confidence.toFixed(2)})</span> : null}
        </dd>
        <dt className="text-slate">Why</dt>
        <dd className="text-amber">{item.review}</dd>
        <dt className="text-slate">Gold</dt>
        <dd className="text-ink-2">{item.goldProductName ?? <span className="italic">not matched yet</span>}</dd>
        {item.goldMembers.length > 0 ? (
          <>
            <dt className="text-slate">Other chains</dt>
            <dd className="text-ink-2">
              <ul className="space-y-0.5">
                {item.goldMembers.map((m) => (
                  <li key={`${m.chainSlug}:${m.rawString}`}>
                    <span className="mr-2 font-mono uppercase text-slate">{m.chainSlug}</span>
                    {m.rawString}
                  </li>
                ))}
              </ul>
            </dd>
          </>
        ) : null}
      </dl>

      <div className="mt-3">
        <BaseInput value={draft} onChange={(e) => setDraft(e.target.value)} aria-label="English name" />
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
          <ActionButton
            variant="approve"
            onClick={() => resolve()}
            loading={resolveMutation.isPending}
            disabled={!item.canonicalNameEn}
          >
            Name is fine
          </ActionButton>
        )}
        {alternative ? (
          <ActionButton variant="neutral" onClick={() => resolve(alternative)} loading={resolveMutation.isPending}>
            Use “{alternative}”
          </ActionButton>
        ) : null}
      </div>
    </div>
  );
};
