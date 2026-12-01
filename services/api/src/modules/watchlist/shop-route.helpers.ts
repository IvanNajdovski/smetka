import type { IShopRoute } from '@smetka/shared-types';

export interface IRoutePoint {
  lat: number;
  lng: number;
}

/** the parts of an OSRM /trip answer we read */
export interface IOsrmTrip {
  code: string;
  trips?: { distance: number; duration: number; geometry: { coordinates: [number, number][] } }[];
  waypoints?: { waypoint_index: number }[];
}

// OSRM takes "lng,lat;lng,lat"
export const osrmCoordinates = (points: IRoutePoint[]): string =>
  points.map((p) => `${p.lng.toFixed(6)},${p.lat.toFixed(6)}`).join(';');

// the points to send: the start first when there is one; `rotation` moves
// stop i to the front (OSRM's open trips must fix the first point, so
// without a start each stop is tried as the first)
export const tripPoints = (stops: IRoutePoint[], start?: IRoutePoint, rotation = 0): { points: IRoutePoint[]; stopAt: number[] } => {
  if (start) return { points: [start, ...stops], stopAt: stops.map((_, i) => i + 1) };
  const first = stops[rotation];
  const rest = stops.filter((_, i) => i !== rotation);
  const points = [first, ...rest];
  return { points, stopAt: stops.map((s) => points.indexOf(s)) };
};

// an OSRM trip answer as our route: the stops' indexes in visiting order,
// the road path, km and minutes. Undefined when OSRM found no trip.
export const toShopRoute = (trip: IOsrmTrip, stopAt: number[]): IShopRoute | undefined => {
  const best = trip.trips?.[0];
  if (trip.code !== 'Ok' || !best || !trip.waypoints) return undefined;
  const visit = stopAt.map((at, stop) => ({ stop, position: trip.waypoints?.[at]?.waypoint_index ?? Infinity }));
  return {
    order: visit.sort((a, b) => a.position - b.position).map((v) => v.stop),
    path: best.geometry.coordinates,
    distanceKm: Math.round(best.distance / 100) / 10,
    durationMin: Math.max(1, Math.round(best.duration / 60)),
  };
};
