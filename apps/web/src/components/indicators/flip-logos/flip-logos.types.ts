import type { ReactNode } from 'react';

export interface IFlipLogosProps {
  /** one logo per stop, in trip order */
  logos: ReactNode[];
  /** the room one logo takes, e.g. "size-8" */
  sizeClass: string;
}
