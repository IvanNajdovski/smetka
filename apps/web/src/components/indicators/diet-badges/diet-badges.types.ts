import type { IProductDietary } from '@smetka/shared-types';

export interface IDietBadgesProps {
  dietary: IProductDietary;
}

export type TDietTone = 'good' | 'warn' | 'neutral';

export interface IDietBadge {
  key: string;
  label: string;
  /** the longer explanation, as the badge's title */
  hint: string;
  tone: TDietTone;
  icon: 'leaf' | 'badge' | 'warn' | 'process' | 'score';
}
