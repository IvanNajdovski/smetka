import { PipelineRunStatusEnum } from '@smetka/shared-types';
import { RunStatusBadge } from '@/components/indicators/run-status-badge/run-status-badge.component';
import { formatRunDuration, formatRunTime } from '@/utils/helpers/run-time.helpers';

import type { IGoldRunCardProps } from './gold-run-card.types';

// one run_gold_daily.sh run: the steps it reached, what it created, gold
// products by number of chains after it
export const GoldRunCard = ({ run }: IGoldRunCardProps) => {
  const current = run.status === PipelineRunStatusEnum.Running ? run.steps.at(-1)?.step : undefined;
  const multi = Object.entries(run.multiChain ?? {}).sort((a, b) => Number(a[0]) - Number(b[0]));

  return (
    <div className="rounded-lg border border-ink-2/15 p-4">
      <div className="flex flex-wrap items-center gap-3">
        <span className="text-sm font-semibold text-foreground">Gold</span>
        <RunStatusBadge status={run.status} />
        <span className="text-sm text-slate">
          {formatRunTime(run.startedAt)} · {formatRunDuration(run.startedAt, run.finishedAt)}
        </span>
        {current && <span className="text-sm text-foreground">now: {current}</span>}
        {run.exitCode !== null && run.exitCode !== 0 && (
          <span className="text-sm text-danger">exit {run.exitCode}</span>
        )}
      </div>
      {run.steps.length > 0 && (
        <p className="mt-2 text-xs text-slate">
          {run.steps.map((s) => `${s.step} ${formatRunTime(s.startedAt).split(', ').at(-1)}`).join(' → ')}
        </p>
      )}
      {run.goldCreated !== null && (
        <dl className="mt-3 grid grid-cols-2 gap-x-6 gap-y-1 text-sm sm:grid-cols-4">
          <div>
            <dt className="text-slate">Gold created</dt>
            <dd className="font-medium text-foreground">{run.goldCreated.toLocaleString()}</dd>
          </div>
          <div>
            <dt className="text-slate">Silver linked</dt>
            <dd className="font-medium text-foreground">{(run.silverLinked ?? 0).toLocaleString()}</dd>
          </div>
          <div className="col-span-2">
            <dt className="text-slate">Products by chains</dt>
            <dd className="font-medium text-foreground">
              {multi.map(([n, count]) => `${n}: ${count.toLocaleString()}`).join(' · ') || '–'}
            </dd>
          </div>
        </dl>
      )}
      {run.syncAborted && (
        <p className="mt-2 text-sm text-amber">Sync stopped on quota; multi-chain merge skipped.</p>
      )}
      <p className="mt-2 text-xs text-slate">
        {[run.logFile && `Log: ${run.logFile}`, run.qualityReport && `Quality: ${run.qualityReport}`,
          run.snapshotFile && `Snapshot: ${run.snapshotFile}`].filter(Boolean).join(' · ')}
      </p>
    </div>
  );
};
