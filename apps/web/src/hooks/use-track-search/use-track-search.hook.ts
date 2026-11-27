import { useEffect, useRef } from 'react';

import { AnalyticsEventEnum } from '@/utils/constants/analytics.constants';
import { AnalyticsServices } from '@/utils/services/analytics.services';

// Sends one `search` event per settled search term: where it happened and
// how many results it found. The text itself is never sent.
export const useTrackSearch = (q: string | undefined, where: string, results: number | undefined, settled: boolean) => {
  const last = useRef<string | undefined>(undefined);
  useEffect(() => {
    if (!q || !settled || results === undefined || last.current === q) return;
    last.current = q;
    AnalyticsServices.track(AnalyticsEventEnum.Search, { where, results });
  }, [q, where, results, settled]);
};
