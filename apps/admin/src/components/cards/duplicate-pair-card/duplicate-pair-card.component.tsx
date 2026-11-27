'use client';

import Link from 'next/link';
import { useState } from 'react';

import { useApproveDuplicateMutation, useRejectDuplicateMutation } from '@/api/queries/admin/admin.queries';

import { ActionButton } from '@/components/buttons/action-button/action-button.component';
import { FormBanner } from '@smetka/ui';
import { GoldRowImages } from '@/components/lists/gold-row-images/gold-row-images.component';
import { ErrorHelpers } from '@/utils/helpers/error.helpers';

import { sizeLabel } from './duplicate-pair-card.helpers';
import type { IDuplicatePairCardProps } from './duplicate-pair-card.types';

// A group of gold products services/ingest/find_gold_duplicates.py is
// confident are one product (same brand, size and numbers, no chain in
// common, every two names alike), side by side with every listing. All are
// ticked and the one with the most listings is kept; untick any that
// differ, then "Merge" moves the ticked ones' listings, photos and barcodes
// into the kept one. "Not the same" records the group as rejected, so none
// of its pairs is suggested or merged again. Photos work as on the Gold
// list: click one to see it full size or remove it, + uploads more.
export const DuplicatePairCard = ({ candidate, onResolved }: IDuplicatePairCardProps) => {
  const approve = useApproveDuplicateMutation();
  const reject = useRejectDuplicateMutation();
  const busy = approve.isPending || reject.isPending;
  const error = approve.error ?? reject.error;

  const members = [...candidate.members].sort((a, b) => b.memberCount - a.memberCount);
  const [ticked, setTicked] = useState<Set<string>>(() => new Set(members.map((m) => m.id)));
  const [keeperId, setKeeperId] = useState(members[0]?.id);

  const selected = members.filter((m) => ticked.has(m.id));
  const keeper = ticked.has(keeperId ?? '') ? keeperId : selected[0]?.id;

  const toggle = (id: string) =>
    setTicked((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });

  const merge = () => {
    if (!keeper || selected.length < 2) return;
    approve.mutate(
      { id: candidate.id, keeperProductId: keeper, memberProductIds: selected.map((m) => m.id) },
      { onSuccess: () => onResolved(candidate.id) },
    );
  };

  return (
    <div className="rounded-lg border border-line bg-surface p-4 text-sm">
      <div className={`grid gap-4 ${members.length > 2 ? 'md:grid-cols-2 2xl:grid-cols-3' : 'md:grid-cols-2'}`}>
        {members.map((g) => {
          const on = ticked.has(g.id);
          return (
            <div key={g.id} className={`min-w-0 rounded-control border p-3 ${on ? 'border-line' : 'border-dashed border-line opacity-50'}`}>
              <div className="mb-2 flex items-center gap-4 text-xs text-slate">
                <label className="flex items-center gap-1.5">
                  <input type="checkbox" checked={on} onChange={() => toggle(g.id)} />
                  Same product
                </label>
                <label className="flex items-center gap-1.5">
                  <input
                    type="radio"
                    name={`keep-${candidate.id}`}
                    checked={keeper === g.id}
                    disabled={!on}
                    onChange={() => setKeeperId(g.id)}
                  />
                  Keep this one
                </label>
              </div>
              <div className="flex flex-wrap gap-3">
                <div className="shrink-0">
                  <GoldRowImages
                    productId={g.id}
                    productName={g.canonicalName}
                    images={(g.images ?? []).map((im) => ({ id: im.id, url: im.url }))}
                  />
                </div>
                <div className="min-w-0">
                  <Link href={`/gold/${g.id}`} className="font-medium text-foreground hover:text-teal hover:underline">
                    {g.canonicalName}
                  </Link>
                  {g.canonicalNameEn ? <div className="text-xs text-slate">{g.canonicalNameEn}</div> : null}
                  <div className="mt-1 text-xs text-slate">
                    {g.brand ?? 'no brand'} · {sizeLabel(g)} · {g.status}
                    {g.imageUrl ? '' : ' · no photo'}
                  </div>
                </div>
              </div>
              <ul className="mt-2 space-y-1 text-xs">
                {g.members.map((m) => (
                  <li key={m.id} className="grid grid-cols-[4.5rem_1fr_auto] gap-2">
                    <span className="font-mono uppercase text-slate">{m.chainSlug}</span>
                    <span className="text-ink-2">{m.rawString}</span>
                    <span className="text-right text-slate">{m.price ? `${m.price} ден` : ''}</span>
                  </li>
                ))}
              </ul>
            </div>
          );
        })}
      </div>

      <p className="mt-3 text-xs text-slate">
        {members.length} products
        {candidate.score !== undefined && candidate.score !== null ? ` · confidence ${Number(candidate.score).toFixed(0)}` : ''}
        {candidate.reasoning ? ` · ${candidate.reasoning}` : ''}
      </p>

      {error ? (
        <div className="mt-3">
          <FormBanner tone="error">{ErrorHelpers.getApiErrorMessage(error, 'Something went wrong — try again.')}</FormBanner>
        </div>
      ) : null}

      <div className="mt-3 flex flex-wrap gap-3">
        <ActionButton variant="approve" onClick={merge} disabled={busy || selected.length < 2} loading={approve.isPending}>
          {selected.length === members.length ? `Merge all ${members.length}` : `Merge ${selected.length} ticked`}
        </ActionButton>
        <ActionButton
          variant="reject"
          onClick={() => reject.mutate(candidate.id, { onSuccess: () => onResolved(candidate.id) })}
          disabled={busy}
          loading={reject.isPending}
        >
          Not the same
        </ActionButton>
      </div>
    </div>
  );
};
