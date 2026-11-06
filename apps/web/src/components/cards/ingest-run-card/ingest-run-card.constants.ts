import { IngestChainOutcomeEnum, IngestJobEnum } from '@smetka/shared-types';

export const INGEST_JOB_LABELS: Record<IngestJobEnum, string> = {
  [IngestJobEnum.PollDaily]: 'Poll',
  [IngestJobEnum.RunDaily]: 'Daily (11:00)',
  [IngestJobEnum.RunRsDaily]: 'Serbia (11:15)',
};

export const OUTCOME_LABELS: Record<IngestChainOutcomeEnum, { label: string; className: string }> = {
  [IngestChainOutcomeEnum.Ingested]: { label: 'ingested', className: 'text-teal' },
  [IngestChainOutcomeEnum.ArchiveFailed]: { label: 'archive failed', className: 'text-danger' },
  [IngestChainOutcomeEnum.ProbeFailed]: { label: 'probe failed', className: 'text-danger' },
  [IngestChainOutcomeEnum.NotOut]: { label: 'not out yet', className: 'text-slate' },
  [IngestChainOutcomeEnum.Already]: { label: 'already in', className: 'text-slate' },
};
