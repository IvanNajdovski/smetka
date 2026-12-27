import type { IShopPlanStore } from '@smetka/shared-types';

export type Point = { lat: number; lng: number };
/** a store on the map: gray when closed now; left out where the map doesn't say */
export type StorePin = Point & { isClosed?: boolean };
export const pinned = (s: IShopPlanStore): s is IShopPlanStore & Point => s.lat != null && s.lng != null;
export const directions = (stops: Point[]) => {
  const points = stops.map((p) => p.lat + ',' + p.lng);
  const end = points.pop();
  if (!end) return;
  const via = points.length ? '&waypoints=' + encodeURIComponent(points.join('|')) : '';
  return 'https://www.google.com/maps/dir/?api=1&travelmode=driving&dir_action=navigate&destination=' + end + via;
};

// Web Mercator, in tiles at zoom 0.
export const project = ({ lat, lng }: Point) => ({
  x: (lng + 180) / 360,
  y: (1 - Math.asinh(Math.tan((lat * Math.PI) / 180)) / Math.PI) / 2,
});
export const unproject = ({ x, y }: { x: number; y: number }): Point => ({
  lat: (Math.atan(Math.sinh(Math.PI * (1 - 2 * y))) * 180) / Math.PI,
  lng: x * 360 - 180,
});
/** the ends of a circle around a point, to fit it or measure it */
export const circleEnds = ({ lat, lng }: Point, km: number): Point[] => [
  { lat: lat + km / 111, lng },
  { lat, lng: lng + km / (111 * Math.cos((lat * Math.PI) / 180)) },
];
/** the shopper in the middle, zoomed out as far as the points need */
export const viewportAround = (centre: Point, points: Point[], width: number, height: number) => {
  const { x, y } = project(centre);
  // each point's mirror image keeps the middle where the shopper is
  const mirrored = points.map(project).flatMap((p) => [p, { x: 2 * x - p.x, y: 2 * y - p.y }]);
  return fitted([{ x, y }, ...mirrored], width, height);
};
export const viewport = (points: Point[], width: number, height: number) => fitted(points.map(project), width, height);
const fitted = (xy: { x: number; y: number }[], width: number, height: number) => {
  const xs = xy.map((p) => p.x),
    ys = xy.map((p) => p.y);
  const left = Math.min(...xs),
    right = Math.max(...xs),
    top = Math.min(...ys),
    bottom = Math.max(...ys);
  const fit = Math.min((width - 80) / (right - left), (height - 100) / (bottom - top));
  return {
    x: (left + right) / 2,
    y: (top + bottom) / 2,
    z: Math.max(6, Math.min(16, Math.floor(Math.log2(fit / 256)))),
  };
};
