import type { ReactNode } from 'react';

export interface ISpendingPart {
  id: string;
  label: string;
  amount: number;
  /** drawn last in a quiet gray: money no category explains */
  isNeutral?: boolean;
}

export type TSliceToken = 'chart-1' | 'chart-2' | 'chart-3' | 'chart-4' | 'chart-5' | 'chart-6' | 'slate' | 'line';

export interface ISpendingSlice extends ISpendingPart {
  token: TSliceToken;
  /** of the whole ring, 0 to 1 */
  share: number;
}

/** a stretch of the ring, 0 to 1 from the middle of the top side */
export interface IRingSpan {
  start: number;
  share: number;
}

export interface ISpendingRingSliceProps extends IRingSpan {
  /** the ring's outline and its length */
  d: string;
  length: number;
  token: TSliceToken;
  from?: IRingSpan;
  isPicked: boolean;
  isDimmed: boolean;
}

export interface ISpendingRingProps {
  slices: ISpendingSlice[];
  /** the part these ones are inside of: they unfold from its place */
  from?: IRingSpan;
  selectedId?: string;
  /** read out for the whole ring; the rows under it are the real controls */
  label: string;
  /** a part, or undefined for the middle */
  onPick: (id?: string) => void;
  /** the figures in the middle */
  children: ReactNode;
}
