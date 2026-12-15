import { IngestJobEnum, PipelineRunKindEnum } from '@smetka/shared-types';

export const RUNS_PAGE_SIZE = 20;

export const RUN_KIND_OPTIONS: { value: PipelineRunKindEnum; label: string; hint: string }[] = [
  {
    value: PipelineRunKindEnum.Ingest,
    label: 'Ingest',
    hint: 'Price-list imports: the half-hourly poll (chains that print an update time), the 11:00 daily run for the rest, and Serbia at 11:15.',
  },
  {
    value: PipelineRunKindEnum.Silver,
    label: 'Silver',
    hint: 'Silver for listings first seen in the last 7 days, at the end of each ingest. A daily quota stop leaves the rest for the next run.',
  },
  {
    value: PipelineRunKindEnum.Gold,
    label: 'Gold',
    hint: 'The daily gold job (starts when the 11:00 import ends): sync, multi-chain merge, cleanups, quality report and snapshot.',
  },
];

export const INGEST_JOB_OPTIONS: { value: IngestJobEnum | ''; label: string }[] = [
  { value: '', label: 'All ingest jobs' },
  { value: IngestJobEnum.PollDaily, label: 'Poll' },
  { value: IngestJobEnum.RunDaily, label: 'Daily (11:00)' },
  { value: IngestJobEnum.RunDailySlow, label: 'Tinex (11:00)' },
  { value: IngestJobEnum.RunRsDaily, label: 'Serbia (11:15)' },
  { value: IngestJobEnum.Manual, label: 'Manual' },
];
