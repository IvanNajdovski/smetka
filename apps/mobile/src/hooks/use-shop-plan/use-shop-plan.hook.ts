import { shopReason } from '@smetka/api-client';
import { ShopPreferenceEnum, type IShopPrefs, type TShopPlace } from '@smetka/shared-types';
import { useMemo, useState } from 'react';

import { useShopPlanQuery } from '@/api/queries/shop/shop.queries';
import { useUserSettings } from '@/api/queries/user-settings/user-settings.queries';
import { useDebounce } from '@/hooks/use-debounce/use-debounce.hook';

import { recommendedPlan } from './use-shop-plan.helpers';

// "Where to buy" for the Shopping screen (apps/web's useShopPlan): the saved
// place and prefs (the account's when signed in, else the phone's), and
// POST /shop/plan for the lines, ticked ones too, so ticking one never
// re-plans the rest; quantities settle for 600 ms first.
export const useShopPlan = (
  items: { id: string; qty: number }[],
  enabled: boolean,
  preferredChainIds: readonly string[],
) => {
  const settings = useUserSettings();
  const [override, setOverride] = useState<IShopPrefs>();

  const current = override ?? settings.shop;
  // the town saved before prefs existed counts as the place
  const savedPlace = current.place;
  const place: TShopPlace | undefined = useMemo(
    () => savedPlace ?? (settings.town ? { town: settings.town } : undefined),
    [savedPlace, settings.town],
  );
  const prefs: IShopPrefs = { ...current, place };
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
      items: lines,
    };
  }, [enabled, place, current.maxKm, current.excludedChainIds, linesKey]);
  const query = useShopPlanQuery(input);
  const preference = current.preference ?? ShopPreferenceEnum.Balanced;
  const recommended = useMemo(
    () => (query.data ? recommendedPlan(query.data, preference, preferredChainIds) : undefined),
    [query.data, preference, preferredChainIds],
  );
  // why the suggested trip is the one (one line on the suggestion card)
  const reason = useMemo(
    () => (query.data ? shopReason(query.data, preference, preferredChainIds) : undefined),
    [query.data, preference, preferredChainIds],
  );

  // every change is saved at once (the sheet has no Apply)
  const savePrefs = (next: IShopPrefs) => {
    setOverride(next);
    if (settings.ready) settings.update({ shop: next });
  };

  return {
    prefs,
    place,
    preference,
    isLoaded: settings.loaded || settings.error,
    savePrefs,
    result: query.data,
    isLoading: query.isFetching && !query.data,
    isError: query.isError,
    retry: () => void query.refetch(),
    recommended,
    reason,
    /** an empty answer's fixes, offered in place */
    fixes: {
      widen:
        place && 'lat' in place && current.maxKm !== undefined && current.maxKm < 10
          ? () => savePrefs({ ...prefs, maxKm: 10 })
          : undefined,
      allMarkets: current.excludedChainIds?.length ? () => savePrefs({ ...prefs, excludedChainIds: [] }) : undefined,
    },
  };
};

export type TShopPlanState = ReturnType<typeof useShopPlan>;
