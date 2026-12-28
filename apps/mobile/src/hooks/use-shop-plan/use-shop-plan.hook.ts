import { shopReason } from '@smetka/api-client';
import { ShopPreferenceEnum, type IShopPrefs, type TShopPlace } from '@smetka/shared-types';
import { useQueryClient } from '@tanstack/react-query';
import { useFocusEffect } from 'expo-router';
import { useCallback, useEffect, useMemo, useState } from 'react';

import { SHOP_PLAN_QUERY_KEY, useShopPlanQuery } from '@/api/queries/shop/shop.queries';
import { useConnection } from '@/context/connection/useConnection.hook';
import { useAppResumes } from '@/hooks/use-app-resumes/use-app-resumes.hook';
import { useShopPrefs } from '@/hooks/use-shop-prefs/use-shop-prefs.hook';
import { useDebounce } from '@/hooks/use-debounce/use-debounce.hook';
import { savedShopPlace } from '@/utils/helpers/shop-place.helpers';
import { isPhonePlace, LivePlaceServices } from '@/utils/services/live-place.services';

import { isPlanOld, lastPlanFor, recommendedPlan } from './use-shop-plan.helpers';

// "Where to buy" for the Shopping screen (apps/web's useShopPlan): the saved
// place and prefs (the account's when signed in, else the phone's), and
// POST /shop/plan for the lines, ticked ones too, so ticking one never
// re-plans the rest; quantities settle for 600 ms first.
export const useShopPlan = (
  items: { id: string; qty: number }[],
  enabled: boolean,
  preferredChainIds: readonly string[],
  /** Shopping: a trip under way is planned from where it was started */
  holdsTrip = false,
  /** a trip is under way */
  isShopping = false,
) => {
  const { settings, current, savePrefs: save } = useShopPrefs();
  // the town saved before prefs existed counts as the place
  const savedPlace = current.place;
  const saved = useMemo(() => savedShopPlace({ place: savedPlace }, settings.town), [savedPlace, settings.town]);
  // "My location", or none saved: where the phone is now (it asks to allow
  // it the first time), as Home; read on every visit and never
  // saved by itself
  const [phone, setPhone] = useState<{ place?: TShopPlace }>();
  const resumes = useAppResumes();
  const [reads, setReads] = useState(0);
  const isSettled = settings.loaded || settings.error;
  const followsPhone = isPhonePlace(saved);
  useFocusEffect(
    useCallback(() => {
      if (!isSettled || !followsPhone) return;
      let active = true;
      void (async () => {
        const held = holdsTrip ? await LivePlaceServices.heldForTrip() : undefined;
        const place = held ?? (await LivePlaceServices.read());
        // labelled as "my location", or it would read as a place put on the map
        if (active) setPhone({ place: place && { ...place, label: 'gps' } });
      })();
      return () => {
        active = false;
      };
    }, [isSettled, followsPhone, saved, holdsTrip, resumes, reads]), // eslint-disable-line react-hooks/exhaustive-deps
  );
  // the coordinates saved with "my location" are never planned from: they may be from another town
  const needsPhone = isSettled && followsPhone && !phone;
  const place = followsPhone ? phone?.place : saved;
  /** the trip starts: its place stays until it ends, wherever the shopper drives */
  const holdPlace = async () => {
    if (followsPhone && place && 'lat' in place) await LivePlaceServices.holdForTrip(place);
    else await LivePlaceServices.endTrip();
  };
  const releasePlace = () => void LivePlaceServices.endTrip().then(() => setReads((n) => n + 1));
  const savePrefs = (change: IShopPrefs) => {
    // a place picked during a trip counts at once
    if ('place' in change) releasePlace();
    save(change);
  };
  const prefs: IShopPrefs = { ...current, place };
  // stores closed today, asked for to plan another day; not kept
  const [includeClosed, setIncludeClosed] = useState(false);
  // a string settles (a new array every render would never stop debouncing)
  const linesKey = useDebounce(items.map((i) => `${i.id}:${i.qty}`).join(','), 600);
  const input = useMemo(() => {
    const lines = linesKey
      ? linesKey.split(',').map((line) => {
          const [id, qty] = line.split(':');
          return { id, qty: Number(qty) };
        })
      : [];
    if (!enabled || !place || lines.length === 0) return undefined;
    const near = 'lat' in place;
    return {
      ...(near ? { lat: place.lat, lng: place.lng, ...(current.maxKm ? { maxKm: current.maxKm } : {}) } : { town: place.town }),
      ...(current.excludedChainIds?.length ? { excludeChainIds: current.excludedChainIds } : {}),
      ...(includeClosed ? { includeClosed } : {}),
      items: lines,
    };
  }, [enabled, place, current.maxKm, current.excludedChainIds, includeClosed, linesKey]);
  const query = useShopPlanQuery(input);
  const preference = current.preference ?? ShopPreferenceEnum.Balanced;
  // no answer: the last plan that still fits
  const client = useQueryClient();
  const { isOffline } = useConnection();
  const needsKept = !query.data && (isOffline || query.failureCount > 0);
  const kept = useMemo(
    () =>
      needsKept && input
        ? lastPlanFor(client.getQueryCache().findAll({ queryKey: SHOP_PLAN_QUERY_KEY }), input)
        : undefined,
    [client, needsKept, input],
  );
  // the app came back to the front: a plan left open since then may be old
  useEffect(() => {
    if (resumes > 0 && !isOffline && query.data && isPlanOld(query.dataUpdatedAt, new Date(), isShopping)) void query.refetch();
  }, [resumes]); // eslint-disable-line react-hooks/exhaustive-deps
  const result = query.data ?? kept?.result;
  const recommended = useMemo(
    () => (result ? recommendedPlan(result, preference, preferredChainIds) : undefined),
    [result, preference, preferredChainIds],
  );
  // why the suggested trip is the one (one line on the suggestion card)
  const reason = useMemo(
    () => (result ? shopReason(result, preference, preferredChainIds) : undefined),
    [result, preference, preferredChainIds],
  );

  return {
    prefs,
    place,
    preference,
    isLoaded: isSettled && !needsPhone,
    /** saves what changes at once (the sheet has no Apply) */
    savePrefs,
    holdPlace,
    releasePlace,
    result,
    /** when it was answered (ms) */
    answeredAt: query.data ? query.dataUpdatedAt : kept?.at,
    // offline there's nothing to wait for
    isLoading: query.isFetching && !result && !isOffline,
    isError: (query.isError || (isOffline && Boolean(input))) && !result,
    retry: () => void query.refetch(),
    recommended,
    reason,
    toggleClosed: setIncludeClosed,
    /** an empty answer's fixes, offered in place */
    fixes: {
      widen:
        place && 'lat' in place && current.maxKm !== undefined && current.maxKm < 10
          ? () => savePrefs({ maxKm: 10 })
          : undefined,
      allMarkets: current.excludedChainIds?.length ? () => savePrefs({ excludedChainIds: [] }) : undefined,
    },
  };
};

export type TShopPlanState = ReturnType<typeof useShopPlan>;
