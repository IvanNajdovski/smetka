import type { IChainStoreAdmin, IStoreHoursDay } from '@smetka/shared-types';

export interface IChainStoreCardProps {
  store: IChainStoreAdmin;
}

/** which week the site shows: a person's, else the chain's, else Google's */
export type TEffectiveSource = 'manual' | 'site' | 'google';

export interface IEffectiveWeek {
  /** every source a day came from, in priority order */
  sources: TEffectiveSource[];
  days: IStoreHoursDay[];
}

/** the dot: open or closed right now, or a store closed for good / for now */
export type TOpenState = 'open' | 'closed' | 'unknown' | 'closedTemporarily' | 'closedPermanently';
