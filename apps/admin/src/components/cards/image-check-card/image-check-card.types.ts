import type { IGoldImageCheck } from '@smetka/shared-types';

export interface IImageCheckCardProps {
  item: IGoldImageCheck;
  /** called once the check is settled */
  onResolved: (id: string) => void;
}
