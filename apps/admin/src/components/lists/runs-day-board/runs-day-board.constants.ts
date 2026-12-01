import { RunsDayStateEnum } from '@smetka/shared-types';

/** each state's badge, and `hint`: what it means (the badge's tooltip and the legend) */
export const DAY_STATE_STYLES: Record<RunsDayStateEnum, { label: string; className: string; row?: string; hint: string }> = {
  [RunsDayStateEnum.Done]: {
    label: 'Done',
    className: 'border-teal/40 text-teal',
    hint: "Today's list was downloaded and parsed, and every new listing is in silver and gold. Nothing to do.",
  },
  [RunsDayStateEnum.RowsWaiting]: {
    label: 'Rows waiting',
    className: 'border-amber/50 text-amber',
    hint: 'Ingested, but some new listings have no silver row yet, or in-scope silver is not in gold yet. Usually cleared by the night gold run (00:30).',
  },
  [RunsDayStateEnum.Running]: {
    label: 'Running',
    className: 'border-ink-2/30 text-foreground',
    hint: 'An import is downloading or parsing this chain right now. Ingest now is off until it ends; Stop ingest stops it.',
  },
  [RunsDayStateEnum.Queued]: {
    label: 'Queued',
    className: 'border-line text-foreground',
    hint: 'An Ingest now for this chain waits for the worker, usually behind the 11:00 run or a poll that is still going. Stop ingest takes it out.',
  },
  [RunsDayStateEnum.NotOut]: {
    label: 'Not out yet',
    className: 'border-line text-slate',
    hint: "The chain was checked and hasn't published today's list yet. The poll checks again every 30 minutes until 16:00.",
  },
  [RunsDayStateEnum.Failed]: {
    label: 'Failed',
    className: 'border-danger/40 text-danger',
    row: 'bg-danger/5',
    hint: "The download or the parse failed, the chain's site couldn't be checked, or the run ended before finishing this chain. The error is shown under it; use Ingest now to retry.",
  },
  [RunsDayStateEnum.Missing]: {
    label: 'Missing',
    className: 'border-danger/40 text-danger',
    row: 'bg-danger/5',
    hint: 'No import touched this chain today: the worker was off, or the run never reached it.',
  },
};

/** the summary chips' order: what needs a look first */
export const DAY_STATE_ORDER: RunsDayStateEnum[] = [
  RunsDayStateEnum.Failed,
  RunsDayStateEnum.Missing,
  RunsDayStateEnum.RowsWaiting,
  RunsDayStateEnum.Running,
  RunsDayStateEnum.Queued,
  RunsDayStateEnum.NotOut,
  RunsDayStateEnum.Done,
];
