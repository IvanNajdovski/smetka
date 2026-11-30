import { IngestJobEnum, IngestProbeEnum, IngestStageStatusEnum } from '@smetka/shared-types';

export const INGEST_JOB_LABELS: Record<IngestJobEnum, string> = {
  [IngestJobEnum.PollDaily]: 'Poll',
  [IngestJobEnum.RunDaily]: 'Daily (11:00)',
  [IngestJobEnum.RunRsDaily]: 'Serbia (11:15)',
  [IngestJobEnum.Manual]: 'Manual (Ingest now)',
};

export const PROBE_LABELS: Record<IngestProbeEnum, string> = {
  [IngestProbeEnum.Due]: 'out today',
  [IngestProbeEnum.Deadline]: 'past 16:00',
  [IngestProbeEnum.NotOut]: 'not out yet',
  [IngestProbeEnum.Already]: 'already in',
  [IngestProbeEnum.ProbeFailed]: 'probe failed',
};

export const STAGE_STYLES: Record<IngestStageStatusEnum, { label: string; className: string }> = {
  [IngestStageStatusEnum.Pending]: { label: 'waiting', className: 'text-slate' },
  [IngestStageStatusEnum.Running]: { label: 'in progress', className: 'text-foreground font-medium' },
  [IngestStageStatusEnum.Ok]: { label: 'done', className: 'text-teal' },
  [IngestStageStatusEnum.Failed]: { label: 'failed', className: 'text-danger font-medium' },
  [IngestStageStatusEnum.Skipped]: { label: '–', className: 'text-slate' },
  [IngestStageStatusEnum.Interrupted]: { label: 'interrupted', className: 'text-amber' },
};
