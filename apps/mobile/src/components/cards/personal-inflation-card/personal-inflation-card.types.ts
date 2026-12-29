import type { IInflationPick, IInflationPoint } from '@smetka/api-client';

export interface IPersonalInflationCardProps {
  points: IInflationPoint[];
  /** up to three chains, "if you shopped only at…"; empty leaves the part out */
  picks: IInflationPick[];
  onSeeAll: () => void;
}
