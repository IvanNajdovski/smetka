import type { IStoreHoursReviewItem } from '@smetka/shared-types';

export interface IStoreHoursCardProps {
  item: IStoreHoursReviewItem;
  /** called once the week is saved — the page drops the card */
  onResolved: (storeId: string) => void;
}

/** one weekday as the form edits it: closed, or up to two periods of typed
 *  HH:MM text; not closed with no times = unknown (not saved) */
export interface IDayForm {
  closed: boolean;
  periods: { opens: string; closes: string }[];
}

export type TWeekForm = Record<number, IDayForm>;
