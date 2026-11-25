'use client';

import { useState } from 'react';

import { ActionButton } from '@/components/buttons/action-button/action-button.component';
import { FormBanner } from '@/components/inputs/form-banner/form-banner.component';

import type { IMergeBarProps } from './merge-bar.types';

/** the bar under a list with two or more rows selected: pick the one to
 *  keep, then merge the others into it (asks once more before merging) */
export const MergeBar = ({ options, keeperId, onKeeperChange, noun, onMerge, onClear, isPending, error }: IMergeBarProps) => {
  const [confirming, setConfirming] = useState(false);

  if (options.length < 2) return null;
  const keeper = options.find((o) => o.id === keeperId);

  return (
    <div className="fixed inset-x-0 bottom-4 z-20 flex justify-center px-4 lg:left-56">
      <div className="flex max-w-3xl flex-wrap items-center gap-3 rounded-xl border border-line bg-surface px-4 py-3 shadow-lg">
        <span className="text-sm font-medium text-foreground">{options.length} selected</span>
        <select
          value={keeperId ?? ''}
          onChange={(e) => {
            setConfirming(false);
            onKeeperChange(e.target.value);
          }}
          aria-label={`${noun} to keep`}
          className="max-w-xs rounded-lg border border-line bg-background px-2 py-1.5 text-sm text-foreground"
        >
          {options.map((o) => (
            <option key={o.id} value={o.id}>
              keep: {o.label}
            </option>
          ))}
        </select>
        {confirming ? (
          <>
            <span className="text-sm text-amber">
              Merge {options.length - 1} into “{keeper?.label}”? The others are deleted.
            </span>
            <ActionButton variant="reject" onClick={onMerge} loading={isPending} disabled={!keeper}>
              Merge
            </ActionButton>
            <ActionButton variant="neutral" onClick={() => setConfirming(false)}>
              Cancel
            </ActionButton>
          </>
        ) : (
          <>
            <ActionButton variant="primary" onClick={() => setConfirming(true)} disabled={!keeper}>
              Merge selected
            </ActionButton>
            <ActionButton variant="neutral" onClick={onClear}>
              Clear
            </ActionButton>
          </>
        )}
        {error ? <FormBanner tone="error">{error}</FormBanner> : null}
      </div>
    </div>
  );
};
