import { IngestStoreStateEnum } from '@smetka/shared-types';

export const STORE_STATE_STYLES: Record<IngestStoreStateEnum, { label: string; className: string }> = {
  [IngestStoreStateEnum.Failed]: { label: 'Failed', className: 'border-danger text-danger' },
  [IngestStoreStateEnum.Downloading]: { label: 'Downloading', className: 'border-teal text-teal' },
  [IngestStoreStateEnum.Pending]: { label: 'Pending', className: 'border-line text-slate' },
  [IngestStoreStateEnum.Done]: { label: 'Downloaded', className: 'border-teal bg-teal-soft text-teal' },
};

export const STORE_STATE_ORDER = [
  IngestStoreStateEnum.Failed,
  IngestStoreStateEnum.Downloading,
  IngestStoreStateEnum.Pending,
  IngestStoreStateEnum.Done,
];
