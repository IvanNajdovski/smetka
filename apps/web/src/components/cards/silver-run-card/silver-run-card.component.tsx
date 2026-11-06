import { RunStatusBadge } from '@/components/indicators/run-status-badge/run-status-badge.component';
import { formatRunDuration, formatRunTime } from '@/utils/helpers/run-time.helpers';

import type { ISilverRunCardProps } from './silver-run-card.types';

// one new_listings.py run: listings that had no silver, what got built,
// what a quota stop left for later
export const SilverRunCard = ({ run }: ISilverRunCardProps) => {
  const perChain = Object.entries(run.perChain).sort((a, b) => b[1] - a[1]);

  return (
    <div className="rounded-lg border border-ink-2/15 p-4">
      <div className="flex flex-wrap items-center gap-3">
        <span className="text-sm font-semibold text-foreground">
          {run.day}
          {run.untilDay && run.untilDay !== run.day ? ` – ${run.untilDay}` : ''}
        </span>
        <RunStatusBadge status={run.status} />
        <span className="text-sm text-slate">
          {formatRunTime(run.startedAt)} · {formatRunDuration(run.startedAt, run.finishedAt)}
        </span>
        {!run.ingestRunId && <span className="text-xs text-slate">manual run</span>}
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
      {perChain.length > 0 && (
        <p className="mt-2 text-xs text-slate">{perChain.map(([chain, n]) => `${chain} ${n}`).join(' · ')}</p>
      )}
      {run.chainsLeft.length > 0 && (
        <p className="mt-2 text-sm text-amber">Daily quota hit; left for later: {run.chainsLeft.join(', ')}</p>
      )}
      {run.errors.map((e) => (
        <p key={e} className="mt-1 text-sm text-danger">
          {e}
        </p>
      ))}
      {run.reportFile && <p className="mt-2 text-xs text-slate">Report: {run.reportFile}</p>}
    </div>
  );
};
