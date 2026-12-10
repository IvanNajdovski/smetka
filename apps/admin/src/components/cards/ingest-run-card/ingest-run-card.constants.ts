import { IngestJobEnum, IngestProbeEnum, IngestStageStatusEnum } from '@smetka/shared-types';

export const INGEST_JOB_LABELS: Record<IngestJobEnum, string> = {
  [IngestJobEnum.PollDaily]: 'Poll',
  [IngestJobEnum.RunDaily]: 'Daily (11:00)',
  [IngestJobEnum.RunDailySlow]: 'Tinex (11:00)',
  [IngestJobEnum.RunRsDaily]: 'Serbia (11:15)',
  [IngestJobEnum.Manual]: 'Manual (Ingest now)',
};

/** what each probe result means (tooltip and legend) */
export const PROBE_HINTS: Record<IngestProbeEnum, string> = {
  [IngestProbeEnum.Due]: "Today's list is published: download it.",
  [IngestProbeEnum.Deadline]: "16:00 passed without a new list: take what the site has, so the day isn't empty.",
  [IngestProbeEnum.NotOut]: "Today's list isn't published yet; checked again in 30 minutes.",
  [IngestProbeEnum.Already]: "Today's list is already in; nothing to do.",
  [IngestProbeEnum.ProbeFailed]: "The chain's site couldn't be reached or read.",
};

export const PROBE_LABELS: Record<IngestProbeEnum, string> = {
  [IngestProbeEnum.Due]: 'out today',
  [IngestProbeEnum.Deadline]: 'past 16:00',
  [IngestProbeEnum.NotOut]: 'not out yet',
  [IngestProbeEnum.Already]: 'already in',
  [IngestProbeEnum.ProbeFailed]: 'probe failed',
};

/** a chain's archive (download) or parse step; `hint` is what it means */
export const STAGE_STYLES: Record<IngestStageStatusEnum, { label: string; className: string; hint: string }> = {
  [IngestStageStatusEnum.Pending]: { label: 'waiting', className: 'text-slate', hint: 'Not started yet: waiting its turn in this run.' },
  [IngestStageStatusEnum.Running]: { label: 'in progress', className: 'text-foreground font-medium', hint: 'Working on it now. Still "in progress" after the run ended means it died mid-step.' },
  [IngestStageStatusEnum.Ok]: { label: 'done', className: 'text-teal', hint: 'The step finished.' },
  [IngestStageStatusEnum.Failed]: { label: 'failed', className: 'text-danger font-medium', hint: 'The step failed; the error is below the table.' },
  [IngestStageStatusEnum.Skipped]: { label: '–', className: 'text-slate', hint: 'Skipped: the list was not out yet or already in.' },
  [IngestStageStatusEnum.Interrupted]: { label: 'interrupted', className: 'text-amber', hint: 'The worker stopped during this step.' },
};
