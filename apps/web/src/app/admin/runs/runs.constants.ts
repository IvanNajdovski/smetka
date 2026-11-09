import { IngestJobEnum } from '@smetka/shared-types';

export type TRunsTab = 'ingest' | 'silver' | 'gold';

export const RUNS_PAGE_SIZE = 20;

export const RUNS_TABS: { tab: TRunsTab; label: string; hint: string }[] = [
  {
    tab: 'ingest',
    label: 'Ingest',
    hint: 'Price-list imports: the half-hourly poll (chains that print an update time), the 11:00 daily run for the rest, and Serbia at 11:15.',
  },
  {
    tab: 'silver',
    label: 'Silver',
    hint: 'Silver for listings first seen in the last 7 days, at the end of each ingest. A daily quota stop leaves the rest for the next run.',
  },
  {
    tab: 'gold',
    label: 'Gold',
    hint: 'The 09:07 gold job: sync, multi-chain merge, cleanups, quality report and snapshot.',
  },
];

export const INGEST_JOB_FILTERS: { job: IngestJobEnum | undefined; label: string }[] = [
  { job: undefined, label: 'All jobs' },
  { job: IngestJobEnum.PollDaily, label: 'Poll' },
  { job: IngestJobEnum.RunDaily, label: 'Daily' },
  { job: IngestJobEnum.RunRsDaily, label: 'Serbia' },
];
