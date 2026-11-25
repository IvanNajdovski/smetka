import type { IProductDietary } from '@smetka/shared-types';

export interface IDietBadgesProps {
  dietary: IProductDietary;
}

export type TDietTone = 'good' | 'warn' | 'neutral';

export interface IDietBadge {
  /** the Diet namespace key: `<key>.label`, and `<key>.hint` for the title */
  key: 'posno' | 'posnoFishOil' | 'vegan' | 'vegetarian' | 'halal' | 'kosher' | 'pork' | 'alcohol' | 'nova' | 'nutri';
  values?: Record<string, string | number>;
  tone: TDietTone;
  icon: 'leaf' | 'badge' | 'warn' | 'process' | 'score';
}
