import type { IShopPlanStore } from '@smetka/shared-types';

export type Point = { lat: number; lng: number };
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
export const viewport = (points: Point[], width: number, height: number) => {
  const xy = points.map(project);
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
