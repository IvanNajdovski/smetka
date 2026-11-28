import { useState } from 'react';

import { PipelineRunSourceEnum } from '@smetka/shared-types';

import { ActionButton } from '@/components/buttons/action-button/action-button.component';
import { RunStatusBadge } from '@/components/indicators/run-status-badge/run-status-badge.component';
import { SilverRunItems } from '@/components/lists/silver-run-items/silver-run-items.component';
import { formatRunDuration, formatRunTime } from '@/utils/helpers/run-time.helpers';

import type { ISilverRunCardProps } from './silver-run-card.types';

// one new_listings.py run: listings that had no silver, what got built,
// what a quota stop left for later; opens to the silver rows it created
export const SilverRunCard = ({ run }: ISilverRunCardProps) => {
  const [open, setOpen] = useState(false);

  return (
    <div className="rounded-lg border border-line p-4">
      <div className="flex flex-wrap items-center gap-3">
        <span className="text-sm font-semibold text-foreground">
          Silver · {run.day}
          {run.untilDay && run.untilDay !== run.day ? ` – ${run.untilDay}` : ''}
        </span>
        <RunStatusBadge status={run.status} />
        <span className="text-sm text-slate">
          started {formatRunTime(run.startedAt)} · {formatRunDuration(run.startedAt, run.finishedAt)}
        </span>
        {run.source === PipelineRunSourceEnum.Manual && <span className="text-xs text-slate">manual run</span>}
      </div>
      <dl className="mt-3 grid grid-cols-2 gap-x-6 gap-y-1 text-sm sm:grid-cols-4">
        <div>
          <dt className="text-slate">Without silver</dt>
          <dd className="font-medium text-foreground">{run.listingsFound.toLocaleString()}</dd>
        </div>
        <div>
          <dt className="text-slate">Silver created</dt>
          <dd className="font-medium text-foreground">{run.silverCreated.toLocaleString()}</dd>
        </div>
        <div>
          <dt className="text-slate">Prices linked</dt>
          <dd className="font-medium text-foreground">{run.pricesLinked.toLocaleString()}</dd>
        </div>
        <div>
          <dt className="text-slate">Still without</dt>
          <dd className="font-medium text-foreground">{run.stillWithout.toLocaleString()}</dd>
        </div>
      </dl>
      {run.chainsLeft.length > 0 && (
        <p className="mt-2 text-sm text-amber">Daily quota hit; left for later: {run.chainsLeft.join(', ')}</p>
      )}
      {run.errors.map((e) => (
        <p key={e} className="mt-1 text-sm text-danger">
          {e}
        </p>
      ))}
      {run.reportFile && <p className="mt-2 text-xs text-slate">Report: {run.reportFile}</p>}
      {(run.silverCreated > 0 || !run.finishedAt) && (
        <div className="mt-3">
          <ActionButton variant="neutral" onClick={() => setOpen((o) => !o)}>
            {open ? 'Hide silver rows' : 'Show silver rows'}
          </ActionButton>
        </div>
      )}
      {open && <SilverRunItems runId={run.id} />}
    </div>
  );
};
