import { PipelineRunStatusEnum } from '@smetka/shared-types';

export const RUN_STATUS_STYLES: Record<PipelineRunStatusEnum, { label: string; className: string }> = {
  [PipelineRunStatusEnum.Queued]: { label: 'Queued', className: 'border-line text-slate' },
  [PipelineRunStatusEnum.Running]: { label: 'Running', className: 'border-ink-2/30 text-foreground' },
  [PipelineRunStatusEnum.Ok]: { label: 'OK', className: 'border-teal/40 text-teal' },
  [PipelineRunStatusEnum.Failed]: { label: 'Failed', className: 'border-danger/40 text-danger' },
  [PipelineRunStatusEnum.Quota]: { label: 'Quota hit', className: 'border-amber/50 text-amber' },
  [PipelineRunStatusEnum.Interrupted]: { label: 'Interrupted', className: 'border-amber/50 text-amber' },
};
