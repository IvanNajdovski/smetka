import { RunsDayStateEnum } from '@smetka/shared-types';

export const DAY_STATE_STYLES: Record<RunsDayStateEnum, { label: string; className: string; row?: string }> = {
  [RunsDayStateEnum.Done]: { label: 'Done', className: 'border-teal/40 text-teal' },
  [RunsDayStateEnum.RowsWaiting]: { label: 'Rows waiting', className: 'border-amber/50 text-amber' },
  [RunsDayStateEnum.Running]: { label: 'Running', className: 'border-ink-2/30 text-foreground' },
  [RunsDayStateEnum.NotOut]: { label: 'Not out yet', className: 'border-line text-slate' },
  [RunsDayStateEnum.Failed]: { label: 'Failed', className: 'border-danger/40 text-danger', row: 'bg-danger/5' },
  [RunsDayStateEnum.Missing]: { label: 'Missing', className: 'border-danger/40 text-danger', row: 'bg-danger/5' },
};

/** the summary chips' order: what needs a look first */
export const DAY_STATE_ORDER: RunsDayStateEnum[] = [
  RunsDayStateEnum.Failed,
  RunsDayStateEnum.Missing,
  RunsDayStateEnum.RowsWaiting,
  RunsDayStateEnum.Running,
  RunsDayStateEnum.NotOut,
  RunsDayStateEnum.Done,
];
