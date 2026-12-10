import { StoreHoursReasonEnum } from '@smetka/shared-types';

export const WEEKDAYS: { day: number; label: string }[] = [
  { day: 1, label: 'Mon' },
  { day: 2, label: 'Tue' },
  { day: 3, label: 'Wed' },
  { day: 4, label: 'Thu' },
  { day: 5, label: 'Fri' },
  { day: 6, label: 'Sat' },
  { day: 7, label: 'Sun' },
];

export const STORE_HOURS_REASON_LABELS: Record<StoreHoursReasonEnum, string> = {
  [StoreHoursReasonEnum.Differ]: 'Chain and Google differ',
  [StoreHoursReasonEnum.GoogleOnly]: 'Google only',
  [StoreHoursReasonEnum.SiteOnly]: 'Chain only (Google couldn’t confirm)',
  [StoreHoursReasonEnum.NoHours]: 'No hours yet',
  [StoreHoursReasonEnum.Done]: 'Entered by you',
};
