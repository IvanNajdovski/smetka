import type { IProductDietary } from '@smetka/shared-types';

export type TDietBadgeTone = 'good' | 'warn' | 'neutral';

/** keys of the Diet namespace (each has `.label`) */
export type TDietBadgeKey = 'posno' | 'posnoFishOil' | 'vegan' | 'vegetarian' | 'halal' | 'kosher' | 'pork' | 'alcohol' | 'nova' | 'nutri';

export interface IDietBadge {
  key: TDietBadgeKey;
  tone: TDietBadgeTone;
  values?: { group?: number; score?: string };
}

export interface IDietBadgesProps {
  dietary: IProductDietary;
}
