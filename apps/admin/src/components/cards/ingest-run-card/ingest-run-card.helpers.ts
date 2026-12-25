import { IngestStageStatusEnum } from '@smetka/shared-types';
import type { IIngestRunChain } from '@smetka/shared-types';

// a chain the probe left alone (not out / already in) has nothing to show
// but its probe verdict; those are folded into one line under the table
export const isWorkedChain = (c: IIngestRunChain): boolean =>
  c.archiveStatus !== IngestStageStatusEnum.Skipped || c.parseStatus === IngestStageStatusEnum.Failed;

export const isFailedChain = (c: IIngestRunChain): boolean =>
  c.archiveStatus === IngestStageStatusEnum.Failed || c.parseStatus === IngestStageStatusEnum.Failed;
