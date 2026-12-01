import type { IShopPlanStore } from '@smetka/shared-types';

type TPoint = { lat: number; lng: number };

export const isPinned = (s: IShopPlanStore): s is IShopPlanStore & TPoint => s.lat !== undefined && s.lng !== undefined;

// straight-line km
export const straightKm = (a: TPoint, b: TPoint): number => {
  const rad = Math.PI / 180;
  const h =
    Math.sin(((b.lat - a.lat) * rad) / 2) ** 2 +
    Math.cos(a.lat * rad) * Math.cos(b.lat * rad) * Math.sin(((b.lng - a.lng) * rad) / 2) ** 2;
  return 12742 * Math.asin(Math.sqrt(h));
};

const permutations = <T,>(items: T[]): T[][] =>
  items.length <= 1 ? [items] : items.flatMap((x, i) => permutations([...items.slice(0, i), ...items.slice(i + 1)]).map((p) => [x, ...p]));

// the visiting order with the shortest straight-line walk from `start` (or
// from whichever stop makes it shortest); at most 3 stops, so every order
// is tried. Stops without a pin keep their place at the end.
export const routeOrder = (stores: IShopPlanStore[], start?: TPoint): IShopPlanStore[] => {
  const pinned = stores.filter(isPinned);
  const rest = stores.filter((s) => !isPinned(s));
  let best = pinned;
  let bestKm = Infinity;
  for (const order of permutations(pinned)) {
    let km = 0;
    let at: TPoint | undefined = start;
    for (const stop of order) {
      if (at) km += straightKm(at, stop);
      at = stop;
    }
    if (km < bestKm) {
      best = order;
      bestKm = km;
    }
  }
  return [...best, ...rest];
};

// total straight-line km of the route (from `start` when known)
export const routeKm = (stores: IShopPlanStore[], start?: TPoint): number => {
  let km = 0;
  let at: TPoint | undefined = start;
  for (const stop of stores.filter(isPinned)) {
    if (at) km += straightKm(at, stop);
    at = stop;
  }
  return km;
};

// a stop for Google Maps: the pin, else the chain and address for Google to find
const stopText = (s: IShopPlanStore): string =>
  isPinned(s) ? `${s.lat.toFixed(6)},${s.lng.toFixed(6)}` : [s.chain.name, s.address ?? s.name, s.town].filter(Boolean).join(', ');

// Google Maps directions through every stop, in order; no origin, so Google
// starts from the device's own location (ours is never put in the URL)
export const routeUrl = (stores: IShopPlanStore[]): string => {
  const stops = stores.map(stopText);
  const params = new URLSearchParams({ api: '1', destination: stops[stops.length - 1] ?? '' });
  if (stops.length > 1) params.set('waypoints', stops.slice(0, -1).join('|'));
  return `https://www.google.com/maps/dir/?${params.toString()}`;
};
