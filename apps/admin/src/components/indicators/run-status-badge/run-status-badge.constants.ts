import { PipelineRunStatusEnum } from '@smetka/shared-types';

/** each run status's badge, and `hint`: what it means (tooltip and legend) */
export const RUN_STATUS_STYLES: Record<PipelineRunStatusEnum, { label: string; className: string; hint: string }> = {
  [PipelineRunStatusEnum.Queued]: { label: 'Queued', className: 'border-line text-slate', hint: 'Asked for (Ingest now); the worker starts it within a minute.' },
  [PipelineRunStatusEnum.Running]: { label: 'Running', className: 'border-ink-2/30 text-foreground', hint: 'The worker is running it now.' },
  [PipelineRunStatusEnum.Ok]: { label: 'OK', className: 'border-teal/40 text-teal', hint: 'The run finished without errors. Check each chain below: a chain can still be not out yet.' },
  [PipelineRunStatusEnum.Failed]: { label: 'Failed', className: 'border-danger/40 text-danger', hint: 'The run stopped with an error (every chain failed, or the script crashed). The chains it finished keep their data.' },
  [PipelineRunStatusEnum.Partial]: { label: 'Partly done', className: 'border-amber/50 text-amber', hint: 'Some chains came in, others failed (named in red below). The ones that came in are complete.' },
  [PipelineRunStatusEnum.Quota]: { label: 'Quota hit', className: 'border-amber/50 text-amber', hint: "A silver or gold run stopped on the AI provider's daily limit. It resumes on the next run." },
  [PipelineRunStatusEnum.Stopping]: {
    label: 'Stopping',
    className: 'border-amber/50 text-amber',
    hint: 'Stop ingest was pressed; the worker stops the script within a minute.',
  },
  [PipelineRunStatusEnum.Stopped]: {
    label: 'Stopped',
    className: 'border-line text-slate',
    hint: 'Stopped from the admin (Stop ingest). What it finished stays; use Ingest now to run the chain again.',
  },
  [PipelineRunStatusEnum.Interrupted]: { label: 'Interrupted', className: 'border-amber/50 text-amber', hint: 'The worker was stopped or restarted while it ran. The next run picks it up.' },
};
