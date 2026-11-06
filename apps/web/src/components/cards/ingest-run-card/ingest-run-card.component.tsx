import { IngestChainOutcomeEnum } from '@smetka/shared-types';
import { RunStatusBadge } from '@/components/indicators/run-status-badge/run-status-badge.component';
import { formatRunDuration, formatRunTime } from '@/utils/helpers/run-time.helpers';

import { INGEST_JOB_LABELS, OUTCOME_LABELS } from './ingest-run-card.constants';
import type { IIngestRunCardProps } from './ingest-run-card.types';

// one ingest run: what happened to each chain. Chains that were only
// "not out yet" / "already in" are folded into one line; they're most of
// every poll.
export const IngestRunCard = ({ run }: IIngestRunCardProps) => {
  const acted = run.chains.filter(
    (c) => c.outcome !== IngestChainOutcomeEnum.NotOut && c.outcome !== IngestChainOutcomeEnum.Already,
  );
  const waiting = run.chains.filter((c) => c.outcome === IngestChainOutcomeEnum.NotOut).map((c) => c.chain);
  const already = run.chains.filter((c) => c.outcome === IngestChainOutcomeEnum.Already).map((c) => c.chain);

  return (
    <div className="rounded-lg border border-ink-2/15 p-4">
      <div className="flex flex-wrap items-center gap-3">
        <span className="text-sm font-semibold text-foreground">{INGEST_JOB_LABELS[run.job] ?? run.job}</span>
        <RunStatusBadge status={run.status} />
        <span className="text-sm text-slate">
          {formatRunTime(run.startedAt)} · {formatRunDuration(run.startedAt, run.finishedAt)}
        </span>
        {run.exitCode !== null && run.exitCode !== 0 && (
          <span className="text-sm text-danger">exit {run.exitCode}</span>
        )}
        <span className="ml-auto text-sm text-slate">{run.ingestedCount} ingested</span>
      </div>
      {acted.length > 0 && (
        <ul className="mt-3 space-y-1 text-sm">
          {acted.map((c) => (
            <li key={c.chain} className="flex flex-wrap gap-x-3">
              <span className="w-28 font-medium text-foreground">{c.chain}</span>
              <span className={OUTCOME_LABELS[c.outcome]?.className}>{OUTCOME_LABELS[c.outcome]?.label ?? c.outcome}</span>
              {c.asOf && <span className="text-slate">as of {c.asOf}</span>}
              {c.newListings !== null && <span className="text-slate">{c.newListings} new listings</span>}
              {c.error && <span className="text-danger">{c.error}</span>}
            </li>
          ))}
        </ul>
      )}
      {(waiting.length > 0 || already.length > 0) && (
        <p className="mt-2 text-xs text-slate">
          {waiting.length > 0 && `Not out yet: ${waiting.join(', ')}. `}
          {already.length > 0 && `Already in today: ${already.join(', ')}.`}
        </p>
      )}
      {run.logFile && <p className="mt-2 text-xs text-slate">Log: {run.logFile}</p>}
    </div>
  );
};
