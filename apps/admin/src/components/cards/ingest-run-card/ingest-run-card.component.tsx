import { PipelineRunStatusEnum } from '@smetka/shared-types';

import { RunStatusBadge } from '@/components/indicators/run-status-badge/run-status-badge.component';
import { formatRunDuration, formatRunTime } from '@/utils/helpers/run-time.helpers';

import { INGEST_JOB_LABELS, PROBE_LABELS, STAGE_STYLES } from './ingest-run-card.constants';
import { isFailedChain, isWorkedChain } from './ingest-run-card.helpers';
import type { IIngestRunCardProps } from './ingest-run-card.types';

// one ingest run: start, progress, and per chain the archive and parse
// stages (in progress, done, failed) with their counts
export const IngestRunCard = ({ run }: IIngestRunCardProps) => {
  const worked = run.chains.filter(isWorkedChain);
  const idle = run.chains.filter((c) => !isWorkedChain(c));

  return (
    <div className="rounded-lg border border-line p-4">
      <div className="flex flex-wrap items-center gap-3">
        <span className="text-sm font-semibold text-foreground">
          Ingest · {INGEST_JOB_LABELS[run.job] ?? run.job}
          {run.requestedChains?.length ? <span className="font-normal text-ink-2"> · {run.requestedChains.join(', ')}</span> : null}
        </span>
        <RunStatusBadge status={run.status} />
        {run.status === PipelineRunStatusEnum.Partial ? (
          <span className="text-sm text-amber">not in: {run.chains.filter(isFailedChain).map((c) => c.chain).join(', ')}</span>
        ) : null}
        <span className="text-sm text-slate">
          started {formatRunTime(run.startedAt)} · {formatRunDuration(run.startedAt, run.finishedAt)}
        </span>
        {run.exitCode !== null && run.exitCode !== 0 && run.status !== PipelineRunStatusEnum.Partial && <span className="text-sm text-danger">exit {run.exitCode}</span>}
        <span className="ml-auto text-sm text-slate">
          {run.ingestedCount} chain{run.ingestedCount === 1 ? '' : 's'} ingested
        </span>
      </div>

      {worked.length > 0 && (
        <div className="mt-3 overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead className="text-xs text-slate">
              <tr>
                <th className="py-1 pr-3 font-normal">Chain</th>
                <th className="py-1 pr-3 font-normal">Archive</th>
                <th className="py-1 pr-3 font-normal">Parse</th>
                <th className="py-1 pr-3 text-right font-normal">Rows</th>
                <th className="py-1 pr-3 text-right font-normal">New prices</th>
                <th className="py-1 text-right font-normal">New listings</th>
              </tr>
            </thead>
            <tbody>
              {worked.map((c) => (
                <tr key={c.chain} className="border-t border-line align-top">
                  <td className="py-1.5 pr-3">
                    <span className="font-medium text-foreground">{c.chain}</span>
                    {c.asOf && <span className="block text-xs text-slate">as of {c.asOf}</span>}
                  </td>
                  <td className="py-1.5 pr-3">
                    <span title={STAGE_STYLES[c.archiveStatus]?.hint} className={`cursor-help ${STAGE_STYLES[c.archiveStatus]?.className ?? ''}`}>{STAGE_STYLES[c.archiveStatus]?.label}</span>
                    {c.archiveFiles !== null && (
                      <span className="block text-xs text-slate">
                        {c.archiveFiles} files, {c.archiveNewFiles ?? 0} new
                      </span>
                    )}
                  </td>
                  <td className="py-1.5 pr-3">
                    <span title={STAGE_STYLES[c.parseStatus]?.hint} className={`cursor-help ${STAGE_STYLES[c.parseStatus]?.className ?? ''}`}>{STAGE_STYLES[c.parseStatus]?.label}</span>
                    {c.parseStores !== null && <span className="block text-xs text-slate">{c.parseStores} stores</span>}
                  </td>
                  <td className="py-1.5 pr-3 text-right text-foreground">{c.parseRows?.toLocaleString() ?? '–'}</td>
                  <td className="py-1.5 pr-3 text-right text-foreground">{c.newPrices?.toLocaleString() ?? '–'}</td>
                  <td className="py-1.5 text-right text-foreground">{c.newListings?.toLocaleString() ?? '–'}</td>
                </tr>
              ))}
            </tbody>
          </table>
          {worked
            .filter((c) => c.error)
            .map((c) => (
              <p key={c.chain} className="mt-1 text-xs text-danger">
                {c.chain}: {c.error}
              </p>
            ))}
        </div>
      )}

      {idle.length > 0 && (
        <p className="mt-2 text-xs text-slate">
          {idle.map((c) => `${c.chain} ${c.probe ? PROBE_LABELS[c.probe] : ''}`.trim()).join(' · ')}
        </p>
      )}
      {run.logFile && <p className="mt-2 text-xs text-slate">Log: {run.logFile}</p>}
    </div>
  );
};
