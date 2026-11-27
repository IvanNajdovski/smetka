import { AnalyticsEventEnum } from '@/utils/constants/analytics.constants';

type TAnalyticsData = Record<string, string | number | boolean>;

interface IUmami {
  track: (name: string, data?: TAnalyticsData) => void;
}

// Sends one named event to Umami. A no-op when the script isn't loaded
// (settings unset, a blocker, the server), so callers never guard it.
export const AnalyticsServices = {
  track(name: AnalyticsEventEnum, data?: TAnalyticsData): void {
    if (typeof window === 'undefined') return;
    const umami = (window as unknown as { umami?: IUmami }).umami;
    try {
      umami?.track(name, data);
    } catch {
      // analytics must never break the page
    }
  },
};
