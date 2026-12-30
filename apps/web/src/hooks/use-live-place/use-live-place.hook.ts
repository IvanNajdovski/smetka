'use client';

import { useEffect, useSyncExternalStore } from 'react';

import { LivePlaceServices } from '@/utils/services/live-place.services';

/**
 * "Near me": where the browser is now. Read when the page opens and when the
 * shopper comes back to it, and followed in between. `isShopping` (only a page
 * with trips passes it): a trip under way stays where it was started.
 */
export const useLivePlace = (enabled: boolean, isShopping?: boolean) => {
  const live = useSyncExternalStore(LivePlaceServices.subscribe, LivePlaceServices.get, LivePlaceServices.getOnServer);
  const { point } = live;

  useEffect(() => {
    if (!enabled) return;
    if (isShopping) {
      if (!LivePlaceServices.resumeTrip()) void LivePlaceServices.refresh();
      return;
    }
    let stop = () => undefined as void;
    let active = true;
    const follow = async () => {
      stop();
      if (document.visibilityState !== 'visible') return;
      await LivePlaceServices.refresh();
      if (!active || document.visibilityState !== 'visible') return;
      stop();
      stop = LivePlaceServices.watch();
    };
    const onVisible = () => void follow();
    onVisible();
    document.addEventListener('visibilitychange', onVisible);
    return () => {
      active = false;
      stop();
      document.removeEventListener('visibilitychange', onVisible);
    };
  }, [enabled, isShopping]);

  useEffect(() => {
    if (enabled && isShopping !== undefined && point) LivePlaceServices.hold(point);
  }, [enabled, isShopping, point]);

  return live;
};
